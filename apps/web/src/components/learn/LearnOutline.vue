<script setup lang="ts">
import type { OutlineItem } from '../../lib/learn.js';

defineProps<{
  nodeTitle: string;
  items: readonly OutlineItem[];
  activeId: string;
}>();

const emit = defineEmits<{
  selectSection: [id: string];
}>();
</script>

<template>
  <nav class="learn-outline" aria-label="节点大纲" data-testid="learn-outline">
    <h2 class="outline-title">{{ nodeTitle }}</h2>
    <ul class="outline-list">
      <li v-for="item in items" :key="item.id">
        <button
          type="button"
          class="outline-item"
          :class="{ active: item.id === activeId }"
          :data-testid="`outline-${item.id}`"
          :data-active="item.id === activeId ? 'true' : 'false'"
          @click="emit('selectSection', item.id)"
        >
          <span class="dot" aria-hidden="true" />
          <span>{{ item.label }}</span>
        </button>
      </li>
    </ul>
  </nav>
</template>

<style scoped>
.learn-outline {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.outline-title {
  margin: 0;
  font-size: 14px;
  color: #101828;
  line-height: 1.4;
}
.outline-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.outline-item {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 8px;
  border: 1px solid transparent;
  background: transparent;
  color: #475467;
  border-radius: 6px;
  padding: 6px 8px;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
}
.outline-item:hover {
  background: #f2f4f7;
}
.outline-item.active {
  background: #eff6ff;
  border-color: #bfdbfe;
  color: #1d4ed8;
  font-weight: 600;
}
.dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: currentColor;
  flex-shrink: 0;
}
</style>
