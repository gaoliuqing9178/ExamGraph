<script setup lang="ts">
import type { LearnView } from '@examgraph/schema';

import type { LearnViewMeta } from '../../lib/learn.js';

defineProps<{
  tabs: readonly LearnViewMeta[];
  activeView: LearnView;
  lectureBadge: string | null;
  diagramBadge: string | null;
  audioBadge: string | null;
}>();

const emit = defineEmits<{
  select: [view: LearnView];
}>();

function badgeFor(
  key: LearnView,
  lectureBadge: string | null,
  diagramBadge: string | null,
  audioBadge: string | null,
): string | null {
  if (key === 'lecture') return lectureBadge;
  if (key === 'diagram') return diagramBadge;
  if (key === 'listen') return audioBadge;
  return null;
}
</script>

<template>
  <div class="learn-tabs" role="tablist" aria-label="学习视图" data-testid="learn-tabs">
    <button
      v-for="tab in tabs"
      :key="tab.key"
      type="button"
      role="tab"
      class="tab-btn"
      :class="{ active: tab.key === activeView }"
      :aria-selected="tab.key === activeView"
      :data-testid="`tab-${tab.key}`"
      @click="emit('select', tab.key)"
    >
      <span>{{ tab.label }}</span>
      <span
        v-if="badgeFor(tab.key, lectureBadge, diagramBadge, audioBadge) !== null"
        class="tab-badge"
      >
        {{ badgeFor(tab.key, lectureBadge, diagramBadge, audioBadge) }}
      </span>
    </button>
  </div>
</template>

<style scoped>
.learn-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  border-bottom: 1px solid #e4e7ec;
  padding-bottom: 8px;
}
.tab-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 1px solid #d0d5dd;
  background: #fff;
  color: #344054;
  border-radius: 8px;
  padding: 6px 12px;
  font-size: 13px;
  cursor: pointer;
}
.tab-btn.active {
  border-color: #2563eb;
  background: #eff6ff;
  color: #1d4ed8;
  font-weight: 600;
}
.tab-badge {
  border-radius: 999px;
  padding: 1px 6px;
  font-size: 11px;
  font-weight: 500;
  background: #fffaeb;
  color: #b54708;
}
</style>
