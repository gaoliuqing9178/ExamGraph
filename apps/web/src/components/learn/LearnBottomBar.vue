<script setup lang="ts">
import { formatElapsed } from '../../lib/learn.js';

defineProps<{
  hasPrev: boolean;
  hasNext: boolean;
  isDone: boolean;
  elapsedSeconds: number;
  busy: boolean;
}>();

const emit = defineEmits<{
  prev: [];
  next: [];
  practice: [];
  complete: [];
}>();
</script>

<template>
  <footer class="learn-bottom-bar" data-testid="learn-bottom-bar">
    <div class="nav-actions">
      <button type="button" data-testid="nav-prev" :disabled="!hasPrev || busy" @click="emit('prev')">
        上一节点
      </button>
      <button type="button" data-testid="action-practice" :disabled="busy" @click="emit('practice')">
        开始练习
      </button>
      <button
        type="button"
        class="primary"
        data-testid="action-complete"
        :disabled="busy || isDone"
        @click="emit('complete')"
      >
        {{ isDone ? '已完成' : '标记完成' }}
      </button>
      <button type="button" data-testid="nav-next" :disabled="!hasNext || busy" @click="emit('next')">
        下一节点
      </button>
    </div>
    <span class="elapsed" data-testid="learn-elapsed">
      已用 {{ formatElapsed(elapsedSeconds) }}
    </span>
  </footer>
</template>

<style scoped>
.learn-bottom-bar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  margin-top: 12px;
  border: 1px solid #e4e7ec;
  border-radius: 10px;
  padding: 10px 14px;
  background: #fff;
}
.nav-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
button {
  border: 1px solid #d0d5dd;
  border-radius: 8px;
  background: #fff;
  color: #344054;
  padding: 6px 12px;
  font-size: 13px;
  cursor: pointer;
}
button.primary {
  border-color: #2563eb;
  background: #2563eb;
  color: #fff;
}
button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.elapsed {
  font-size: 13px;
  color: #475467;
}
</style>
