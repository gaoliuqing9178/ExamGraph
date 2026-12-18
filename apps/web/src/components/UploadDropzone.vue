<script lang="ts">
import type { UploadFileKind } from '../lib/uploads.js';

export interface UploadFileItem {
  id: string;
  file: File;
  name: string;
  size: number;
  kind: UploadFileKind;
  status: 'pending' | 'uploading' | 'success' | 'error';
  progress: number;
  error?: string;
  docId?: string;
}
</script>

<script setup lang="ts">
import { ref } from 'vue';

const props = withDefaults(
  defineProps<{
    files: readonly UploadFileItem[];
    disabled?: boolean;
  }>(),
  { disabled: false },
);

const emit = defineEmits<{
  add: [files: File[]];
  remove: [id: string];
  retry: [id: string];
}>();

const inputRef = ref<HTMLInputElement | null>(null);
const dragging = ref(false);

function openPicker(): void {
  if (props.disabled) return;
  inputRef.value?.click();
}

function onDragOver(event: DragEvent): void {
  event.preventDefault();
  if (!props.disabled) dragging.value = true;
}

function onDragLeave(): void {
  dragging.value = false;
}

function onDrop(event: DragEvent): void {
  event.preventDefault();
  dragging.value = false;
  if (props.disabled) return;
  const dropped = Array.from(event.dataTransfer?.files ?? []);
  if (dropped.length > 0) emit('add', dropped);
}

function onInputChange(event: Event): void {
  const input = event.target as HTMLInputElement;
  const picked = Array.from(input.files ?? []);
  if (picked.length > 0) emit('add', picked);
  input.value = '';
}

const STATUS_LABELS: Record<UploadFileItem['status'], string> = {
  pending: '待上传',
  uploading: '上传中',
  success: '已上传',
  error: '上传失败',
};

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}
</script>

<template>
  <div class="dropzone-wrap">
    <div
      class="dropzone"
      :class="{ dragging, disabled: props.disabled }"
      data-testid="upload-dropzone"
      role="button"
      tabindex="0"
      aria-label="拖拽或点击上传 PPTX / PDF"
      @click="openPicker"
      @keydown.enter.prevent="openPicker"
      @keydown.space.prevent="openPicker"
      @dragover="onDragOver"
      @dragleave="onDragLeave"
      @drop="onDrop"
    >
      <input
        ref="inputRef"
        class="file-input"
        type="file"
        multiple
        accept=".pptx,.pdf"
        data-testid="upload-input"
        :disabled="props.disabled"
        @change="onInputChange"
        @click.stop
      />
      <p class="dropzone-title">将 PPTX / PDF 拖到这里，或点击选择（可多选）</p>
      <p class="dropzone-hint">支持混合上传，单文件上限 200 MB；不支持 .ppt 旧格式</p>
    </div>

    <ul v-if="props.files.length > 0" class="file-list" data-testid="upload-file-list">
      <li
        v-for="item in props.files"
        :key="item.id"
        class="file-row"
        :class="item.status"
        data-testid="upload-file"
        :data-status="item.status"
        :data-kind="item.kind"
      >
        <div class="file-meta">
          <span class="file-name">{{ item.name }}</span>
          <span class="file-size">{{ formatSize(item.size) }}</span>
          <span class="file-status">{{ STATUS_LABELS[item.status] }}</span>
        </div>
        <div
          class="progress-track"
          role="progressbar"
          :aria-valuemin="0"
          :aria-valuemax="100"
          :aria-valuenow="item.progress"
          :data-testid="`file-progress-${item.id}`"
        >
          <div class="progress-bar" :style="{ width: `${item.progress}%` }" />
        </div>
        <span class="progress-text">{{ item.progress }}%</span>
        <span v-if="item.error !== undefined" class="file-error">{{ item.error }}</span>
        <div class="file-actions">
          <button
            v-if="item.status === 'error'"
            type="button"
            data-testid="retry-file"
            :disabled="props.disabled"
            @click.stop="emit('retry', item.id)"
          >
            重试
          </button>
          <button
            type="button"
            data-testid="remove-file"
            :disabled="props.disabled || item.status === 'uploading'"
            @click.stop="emit('remove', item.id)"
          >
            移除
          </button>
        </div>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.dropzone-wrap {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.dropzone {
  position: relative;
  border: 2px dashed #b8c4dc;
  border-radius: 10px;
  padding: 24px 16px;
  text-align: center;
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    background-color 0.15s ease;
}
.dropzone.dragging {
  border-color: #2f6fed;
  background: #eef4ff;
}
.dropzone.disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.file-input {
  display: none;
}
.dropzone-title {
  margin: 0 0 6px;
  font-weight: 600;
}
.dropzone-hint {
  margin: 0;
  color: #667085;
  font-size: 13px;
}
.file-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.file-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 6px 12px;
  align-items: center;
  border: 1px solid #e4e7ec;
  border-radius: 8px;
  padding: 10px 12px;
}
.file-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: baseline;
  min-width: 0;
}
.file-name {
  font-weight: 600;
  overflow-wrap: anywhere;
}
.file-size,
.file-status {
  color: #667085;
  font-size: 12px;
}
.progress-track {
  grid-column: 1 / 2;
  height: 8px;
  border-radius: 999px;
  background: #eef2f7;
  overflow: hidden;
}
.progress-bar {
  height: 100%;
  background: #2f6fed;
  transition: width 0.15s ease;
}
.file-row.error .progress-bar {
  background: #d92d20;
}
.progress-text {
  font-size: 12px;
  color: #475467;
  min-width: 40px;
  text-align: right;
}
.file-error {
  grid-column: 1 / -1;
  color: #d92d20;
  font-size: 13px;
}
.file-actions {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
}
.file-actions button {
  border: 1px solid #d0d5dd;
  background: #fff;
  border-radius: 6px;
  padding: 4px 10px;
  cursor: pointer;
}
.file-actions button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
</style>
