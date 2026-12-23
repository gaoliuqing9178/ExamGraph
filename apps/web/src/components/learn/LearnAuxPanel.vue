<script setup lang="ts">
import type { Evidence, ExamQuestion, KnowledgeNode } from '@examgraph/schema';
import { ref } from 'vue';
import { RouterLink } from 'vue-router';

import { MISUNDERSTOOD_TAGS } from '../../lib/learn.js';

const props = defineProps<{
  courseId: string;
  node: KnowledgeNode | null;
  evidence: readonly Evidence[];
  exams: readonly ExamQuestion[];
  submitting: boolean;
  feedbackMessage: string;
}>();

const emit = defineEmits<{
  locateEvidence: [ev: Evidence];
  openEvidenceDrawer: [];
  submitMisunderstood: [reason: string];
}>();

const note = ref('');
const selectedTag = ref<string | null>(null);

function pickTag(tag: string): void {
  selectedTag.value = selectedTag.value === tag ? null : tag;
}

function submitFeedback(): void {
  const parts = [selectedTag.value ?? '', note.value.trim()].filter((part) => part !== '');
  emit('submitMisunderstood', parts.join('：') || '需要重新梳理');
  note.value = '';
  selectedTag.value = null;
}

function examScoreText(exam: ExamQuestion): string {
  return `${exam.year ?? '模拟'} · ${exam.questionNo || exam.id}（${exam.totalScore} 分）`;
}

function formatEvidenceLabel(ev: Evidence): string {
  if (ev.blocks.length <= 6) {
    return `第 ${ev.page} 页 · 块 ${ev.blocks.join(', ')}`;
  }
  return `第 ${ev.page} 页 · ${ev.blocks.slice(0, 4).join(', ')} 等 ${ev.blocks.length} 块`;
}
</script>

<template>
  <aside class="aux-panel" aria-label="辅助面板" data-testid="learn-aux-panel">
    <section class="aux-block">
      <h3>证据（页 / 块）</h3>
      <button
        v-if="evidence.length > 0"
        type="button"
        class="link-btn"
        data-testid="open-evidence-drawer"
        @click="emit('openEvidenceDrawer')"
      >
        打开原页证据抽屉 →
      </button>
      <p v-if="evidence.length === 0" class="muted">暂无引用依据。</p>
      <ul v-else class="aux-list">
        <li v-for="(ev, idx) in evidence" :key="`${ev.docId}-${ev.page}-${idx}`">
          <button
            type="button"
            class="link-btn"
            data-testid="aux-evidence-item"
            @click="emit('locateEvidence', ev)"
          >
            {{ formatEvidenceLabel(ev) }}
          </button>
        </li>
      </ul>
    </section>

    <section class="aux-block">
      <h3>关联真题</h3>
      <p v-if="exams.length === 0" class="muted">暂无关联真题记录。</p>
      <ul v-else class="aux-list">
        <li v-for="exam in exams" :key="exam.id" class="exam-item">
          {{ examScoreText(exam) }}
        </li>
      </ul>
    </section>

    <section class="aux-block">
      <h3>术语表</h3>
      <p v-if="(props.node?.terms.length ?? 0) === 0" class="muted">暂无术语。</p>
      <dl v-else class="term-list">
        <template v-for="item in props.node?.terms ?? []" :key="item.term">
          <dt>{{ item.term }}</dt>
          <dd>{{ item.def }}</dd>
        </template>
      </dl>
    </section>

    <section class="aux-block" data-testid="misunderstood-section">
      <h3>我哪里没懂</h3>
      <div class="tag-row">
        <button
          v-for="(tag, idx) in MISUNDERSTOOD_TAGS"
          :key="tag"
          type="button"
          class="tag-btn"
          :class="{ active: selectedTag === tag }"
          :data-testid="`misunderstood-tag-${idx}`"
          @click="pickTag(tag)"
        >
          {{ tag }}
        </button>
      </div>
      <textarea
        v-model="note"
        rows="2"
        placeholder="补充说明（当前版本仅记录节点级反馈，备注暂不入库）"
        class="note-input"
        data-testid="misunderstood-input"
      />
      <button
        type="button"
        class="submit-btn"
        :disabled="submitting"
        data-testid="misunderstood-submit"
        @click="submitFeedback"
      >
        {{ submitting ? '提交中…' : '反馈给系统（下次更重难点）' }}
      </button>
      <p v-if="feedbackMessage !== ''" class="feedback-ok" role="status" data-testid="misunderstood-ok">
        {{ feedbackMessage }}
      </p>
    </section>

    <section class="aux-block">
      <h3>快捷调参</h3>
      <div class="quick-links">
        <RouterLink :to="`/c/${encodeURIComponent(courseId)}/setup`">修改目标与预算</RouterLink>
        <RouterLink :to="`/c/${encodeURIComponent(courseId)}/graph`">依赖画布</RouterLink>
        <RouterLink :to="`/c/${encodeURIComponent(courseId)}/settings`">AI 讲解设置</RouterLink>
      </div>
    </section>
  </aside>
</template>

<style scoped>
.aux-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
  font-size: 13px;
}
.aux-block h3 {
  margin: 0 0 6px;
  font-size: 13px;
  color: #101828;
}
.muted {
  margin: 0;
  color: #667085;
  font-size: 12px;
}
.aux-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.link-btn {
  border: none;
  background: transparent;
  color: #2563eb;
  padding: 2px 0;
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}
.exam-item {
  font-size: 12px;
  color: #344054;
}
.term-list {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.term-list dt {
  font-weight: 600;
  font-size: 12px;
  color: #101828;
}
.term-list dd {
  margin: 0 0 4px;
  font-size: 12px;
  color: #475467;
}
.tag-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 6px;
}
.tag-btn {
  border: 1px solid #d0d5dd;
  border-radius: 999px;
  background: #fff;
  color: #344054;
  padding: 2px 8px;
  font-size: 12px;
  cursor: pointer;
}
.tag-btn.active {
  border-color: #2563eb;
  background: #eff6ff;
  color: #1d4ed8;
}
.note-input {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid #d0d5dd;
  border-radius: 8px;
  padding: 6px 8px;
  font-size: 12px;
  resize: vertical;
  margin-bottom: 6px;
}
.submit-btn {
  width: 100%;
  border: 1px solid #2563eb;
  border-radius: 8px;
  background: #2563eb;
  color: #fff;
  padding: 6px 10px;
  font-size: 12px;
  cursor: pointer;
}
.submit-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.feedback-ok {
  margin: 6px 0 0;
  color: #067647;
  font-size: 12px;
}
.quick-links {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
}
.quick-links a {
  color: #2563eb;
  text-decoration: none;
}
</style>
