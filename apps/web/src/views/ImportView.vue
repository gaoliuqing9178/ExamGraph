<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useRoute } from 'vue-router';

import { getApiClient } from '../api/client.js';
import type { SseEvent, SseStatus, SseSubscription } from '../api/sse.js';
import { useUiStore } from '../stores/ui.js';

const route = useRoute();
const ui = useUiStore();

const jobId = computed(() => String(route.params.jobId ?? ''));
const paramsText = computed(() =>
  JSON.stringify({
    id: route.params.id ?? null,
    jobId: route.params.jobId ?? null,
    nodeId: route.params.nodeId ?? null,
  }),
);
const status = ref<SseStatus>('connecting');
const logs = ref<string[]>([]);
let subscription: SseSubscription | null = null;

const statusLabels: Record<SseStatus, string> = {
  connecting: '连接中',
  open: '已连接',
  reconnecting: '重连中',
  closed: '已关闭',
};

function push(line: string): void {
  logs.value = [...logs.value, line];
}

onMounted(() => {
  subscription = getApiClient().subscribeJobEvents(jobId.value, {
    onEvent: (event: SseEvent) => {
      push(`事件 ${event.event} #${event.id ?? '-'}：${event.data}`);
    },
    onStatusChange: (next, info) => {
      status.value = next;
      ui.setConnection({ status: next, attempts: info.attempts, lastEventId: info.lastEventId });
      if (next === 'open' && info.attempts > 0) {
        push(`已重连（失败 ${info.attempts} 次后恢复），Last-Event-ID=${info.lastEventId ?? '无'}`);
      } else if (next === 'reconnecting') {
        push(`连接中断，准备重连（已失败 ${info.attempts} 次）`);
      } else if (next === 'open') {
        push('连接已建立');
      }
    },
  });
});

onUnmounted(() => {
  subscription?.close();
});
</script>

<template>
  <section data-testid="route-view" data-route="import">
    <h1>导入进度</h1>
    <p>
      jobId：<span data-testid="job-id">{{ jobId }}</span>
    </p>
    <p>
      连接状态：<span data-testid="sse-status">{{ statusLabels[status] }}</span>
    </p>
    <pre data-testid="route-params">{{ paramsText }}</pre>
    <ol class="sse-log" data-testid="sse-log">
      <li v-for="(line, index) in logs" :key="index">{{ line }}</li>
    </ol>
  </section>
</template>

<style scoped>
.sse-log {
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 0.875rem;
  line-height: 1.6;
}
</style>
