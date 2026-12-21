<script setup lang="ts">
import type { PlanTask } from '@examgraph/schema';
import { computed } from 'vue';
import { RouterLink } from 'vue-router';

import { KIND_LABELS, modeBadge } from '../lib/plan.js';

const props = withDefaults(
  defineProps<{
    task: PlanTask;
    index: number;
    title: string;
    courseId: string;
    locked?: boolean;
    busy?: boolean;
  }>(),
  { locked: false, busy: false },
);

const emit = defineEmits<{ complete: [task: PlanTask] }>();

const primaryBadge = computed(() => modeBadge(props.task.modes[0] ?? 'read'));
const kindLabel = computed(() => KIND_LABELS[props.task.kind]);
const stabilityLabel = computed(() => {
  if (props.task.stability === 'robust') return '稳健必学';
  if (props.task.stability === 'borderline') return '边界摇摆';
  return '';
});
const audioReady = computed(() => props.task.audioStatus === 'ready');
const audioLabel = computed(() => (audioReady.value ? '音频已就绪' : '音频未就绪'));
const diagramLabel = computed(() => {
  if (props.task.diagram === 'required') return '📊 图表（必需）';
  if (props.task.diagram === 'optional') return '📊 图表（可选）';
  return '';
});
const lectureLabel = computed(() => {
  if (props.task.lectureStatus === 'ready') return '讲义已就绪';
  if (props.task.lectureStatus === 'degraded') return '讲义降级';
  return '讲义待生成';
});
const gainText = computed(() => `+${props.task.gain.toFixed(1)} 分`);
const minutesText = computed(() => {
  const rounded = Number.isInteger(props.task.minutes)
    ? String(props.task.minutes)
    : props.task.minutes.toFixed(1);
  return `${rounded} 分钟`;
});
</script>

<template>
  <article
    class="task-card"
    data-testid="task-card"
    :data-task-id="task.id"
    :data-node-id="task.nodeId"
    :data-kind="task.kind"
    :data-mode="task.modes[0]"
    :data-audio-status="task.audioStatus"
    :data-lecture-status="task.lectureStatus"
    :data-diagram="task.diagram"
    :data-locked="locked ? 'true' : 'false'"
  >
    <header class="card-head">
      <span class="task-index" data-testid="task-index">{{ index }}</span>
      <span class="task-kind" data-testid="task-kind">{{ kindLabel }}</span>
      <span v-if="task.floor" class="task-floor" data-testid="task-floor">保底</span>
      <span v-if="locked" class="task-locked" data-testid="locked-badge">已锁定</span>
      <span
        class="mode-badge"
        data-testid="mode-badge"
        :data-mode="task.modes[0]"
      >
        {{ primaryBadge.icon }} {{ primaryBadge.label }}
      </span>
    </header>

    <h3 class="task-title" data-testid="task-title">{{ title }}</h3>

    <p class="task-meta">
      <span data-testid="task-minutes">{{ minutesText }}</span>
      <span class="meta-sep">·</span>
      <span data-testid="task-gain">预期提分 {{ gainText }}</span>
      <template v-if="stabilityLabel !== ''">
        <span class="meta-sep">·</span>
        <span class="task-stability" data-testid="task-stability">{{ stabilityLabel }}</span>
      </template>
    </p>

    <div class="asset-row">
      <span
        class="audio-readiness"
        data-testid="audio-readiness"
        :data-audio-status="task.audioStatus"
      >
        <span class="dot" :class="audioReady ? 'ready-dot' : 'gray-dot'" aria-hidden="true" />
        {{ audioLabel }}
      </span>
      <span
        v-if="diagramLabel !== ''"
        class="asset-chip"
        data-testid="diagram-badge"
        :data-diagram="task.diagram"
      >
        {{ diagramLabel }}
      </span>
      <span
        class="asset-chip"
        data-testid="lecture-status"
        :data-lecture-status="task.lectureStatus"
      >
        {{ lectureLabel }}
      </span>
    </div>

    <div class="card-actions">
      <RouterLink
        class="primary-action"
        data-testid="start-learning"
        :to="{ name: 'learn', params: { id: courseId, nodeId: task.nodeId } }"
      >
        开始学习 →
      </RouterLink>
      <RouterLink
        class="secondary-action"
        data-testid="view-evidence"
        :to="{
          name: 'learn',
          params: { id: courseId, nodeId: task.nodeId },
          query: { view: 'source' },
        }"
      >
        查看原页证据
      </RouterLink>
      <button
        type="button"
        class="complete-action"
        data-testid="complete-task"
        :disabled="busy"
        @click="emit('complete', task)"
      >
        {{ busy ? '保存中…' : '标记完成' }}
      </button>
    </div>
  </article>
</template>

<style scoped>
.task-card {
  border: 1px solid #e4e7ec;
  border-radius: 12px;
  padding: 14px 16px;
  background: #fff;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.card-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.task-index {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 999px;
  background: #eef2ff;
  color: #2f6fed;
  font-weight: 700;
  font-size: 12px;
}
.task-kind,
.task-floor,
.task-locked,
.mode-badge,
.asset-chip {
  border-radius: 999px;
  padding: 2px 8px;
  font-size: 12px;
  line-height: 1.6;
}
.task-kind {
  background: #f2f4f7;
  color: #344054;
}
.task-floor {
  background: #fef0c7;
  color: #93370d;
}
.task-locked {
  background: #e0f2fe;
  color: #075985;
}
.mode-badge {
  background: #eef4ff;
  color: #1d4ed8;
  font-weight: 600;
}
.task-title {
  margin: 0;
  font-size: 16px;
}
.task-meta {
  margin: 0;
  color: #475467;
  font-size: 13px;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}
.meta-sep {
  color: #98a2b3;
}
.task-stability {
  color: #067647;
  font-weight: 600;
}
.asset-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  font-size: 12px;
  color: #475467;
}
.audio-readiness {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  display: inline-block;
}
.ready-dot {
  background: #12b76a;
}
.gray-dot {
  background: #98a2b3;
}
.asset-chip {
  background: #f9fafb;
  color: #475467;
}
.card-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-top: 2px;
}
.primary-action {
  background: #2f6fed;
  color: #fff;
  text-decoration: none;
  padding: 8px 14px;
  border-radius: 8px;
  font-weight: 600;
}
.secondary-action {
  color: #2f6fed;
  text-decoration: none;
  font-size: 13px;
}
.complete-action {
  margin-left: auto;
  font: inherit;
  font-size: 13px;
  padding: 6px 12px;
  border-radius: 8px;
  border: 1px solid #d0d5dd;
  background: #fff;
  cursor: pointer;
}
.complete-action:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
</style>
