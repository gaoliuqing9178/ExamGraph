<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRoute } from 'vue-router';

import { isAiExplainEnabled, setAiExplainEnabled } from '../settings.js';

const route = useRoute();
const routeParamsText = computed(() =>
  JSON.stringify({
    id: route.params.id ?? null,
    jobId: route.params.jobId ?? null,
    nodeId: route.params.nodeId ?? null,
  }),
);
const aiExplainEnabled = ref(isAiExplainEnabled());
const savedMessage = ref('');

function handleToggleAiExplain(event: Event): void {
  const checked = (event.target as HTMLInputElement).checked;
  aiExplainEnabled.value = checked;
  setAiExplainEnabled(checked);
  savedMessage.value = checked ? '已启用 AI 讲解' : '已关闭 AI 讲解（学习页仅保留原页与练习）';
}
</script>

<template>
  <section
    class="settings-page"
    data-testid="route-view"
    data-route="settings"
    :data-course-id="String(route.params.id ?? '')"
  >
    <pre hidden data-testid="route-params">{{ routeParamsText }}</pre>
    <header>
      <h1>设置</h1>
      <p class="lead">隐私、导出、删除、语音音色与界面偏好。</p>
    </header>

    <section class="settings-card" aria-labelledby="ai-explain-title">
      <h2 id="ai-explain-title">AI 讲解</h2>
      <label class="toggle-row">
        <input
          type="checkbox"
          data-testid="toggle-ai-explain"
          :checked="aiExplainEnabled"
          @change="handleToggleAiExplain"
        />
        <span>启用 AI 讲解（关闭后学习页仅保留原页与练习）</span>
      </label>
      <p v-if="savedMessage !== ''" class="saved" role="status" data-testid="settings-saved">
        {{ savedMessage }}
      </p>
    </section>
  </section>
</template>

<style scoped>
.settings-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.settings-page h1 {
  margin: 0 0 4px;
}
.lead {
  margin: 0;
  color: #475467;
  font-size: 14px;
}
.settings-card {
  border: 1px solid #e4e7ec;
  border-radius: 10px;
  padding: 16px;
  background: #fff;
}
.settings-card h2 {
  margin: 0 0 10px;
  font-size: 16px;
}
.toggle-row {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  font-size: 14px;
}
.saved {
  margin: 8px 0 0;
  color: #067647;
  font-size: 13px;
}
</style>
