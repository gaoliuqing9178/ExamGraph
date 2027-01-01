<script setup lang="ts">
import type { Evidence, KnowledgeNode, Lecture } from '@examgraph/schema';
import 'katex/dist/katex.min.css';
import { computed, ref } from 'vue';

import { formatLectureTimestamp, renderLatex } from '../../lib/katex.js';
import { formatSourceCoverageBadge } from '../../lib/learn.js';

const props = defineProps<{
  node: KnowledgeNode | null;
  lecture: Lecture | null;
  lectureStatus: 'loading' | 'ready' | 'pending' | 'error';
  lectureError?: string;
  generatedAt: string | null;
}>();

const emit = defineEmits<{
  locateEvidence: [ev: Evidence];
  switchView: [view: 'source' | 'practice'];
  retryLecture: [];
}>();

const glossaryOpen = ref(false);

const coverageBadge = computed(() => formatSourceCoverageBadge(props.lecture));
const isDegraded = computed(
  () =>
    props.lecture !== null &&
    (props.lecture.status === 'degraded' || props.lecture.sourceCoverage < 0.6),
);
const timestampText = computed(() => formatLectureTimestamp(props.generatedAt));
const terms = computed(() => props.node?.terms ?? []);

function renderedFormula(formula: string) {
  return renderLatex(formula, true);
}
</script>

<template>
  <div v-if="lectureStatus === 'error'" class="placeholder error-placeholder" role="alert" data-testid="lecture-error">
    <p><strong>讲义加载失败</strong>：{{ lectureError || '请稍后重试。' }}</p>
    <div class="placeholder-actions">
      <button type="button" data-testid="lecture-retry" @click="emit('retryLecture')">重试加载讲义</button>
      <button type="button" @click="emit('switchView', 'source')">查看原页</button>
      <button type="button" @click="emit('switchView', 'practice')">开始练习</button>
    </div>
  </div>

  <div v-else-if="lectureStatus === 'loading' || lectureStatus === 'pending'" class="placeholder" data-testid="lecture-placeholder">
    <p><strong>讲义生成中</strong>，可先切换至「原页」或「练习」继续学习。</p>
    <div class="placeholder-actions">
      <button type="button" @click="emit('switchView', 'source')">查看原页</button>
      <button type="button" @click="emit('switchView', 'practice')">开始练习</button>
    </div>
  </div>

  <article v-else-if="lecture !== null" class="lecture-article">
    <div class="attribution">
      <span data-testid="lecture-source-meta">
        AI 生成讲义 · {{ timestampText }} · 请结合原页核对
      </span>
      <span
        v-if="coverageBadge !== null"
        class="coverage-badge"
        :class="{ degraded: coverageBadge.degraded }"
        data-testid="lecture-coverage"
      >
        {{ coverageBadge.text }}
      </span>
      <button
        type="button"
        class="glossary-btn"
        :aria-expanded="glossaryOpen"
        data-testid="glossary-toggle"
        @click="glossaryOpen = !glossaryOpen"
      >
        术语表（{{ terms.length }}）
      </button>
    </div>

    <div
      v-if="isDegraded"
      class="degraded-banner"
      role="status"
      data-testid="lecture-degraded-banner"
    >
      本讲义部分内容未能在课件中找到原文依据，请以原页为准。
    </div>

    <aside
      v-if="glossaryOpen"
      class="glossary-drawer"
      aria-label="术语表抽屉"
      data-testid="glossary-drawer"
    >
      <div class="drawer-head">
        <strong>本节点术语表（{{ terms.length }}）</strong>
        <button
          type="button"
          class="locate-btn"
          aria-label="关闭术语表"
          data-testid="glossary-close"
          @click="glossaryOpen = false"
        >
          关闭
        </button>
      </div>
      <p v-if="terms.length === 0" class="muted">当前节点暂无术语定义。</p>
      <dl v-else class="glossary-list">
        <template v-for="item in terms" :key="item.term">
          <dt>{{ item.term }}</dt>
          <dd>{{ item.def }}</dd>
        </template>
      </dl>
    </aside>

    <section id="sec-tldr" class="lecture-section">
      <h3>一句话结论</h3>
      <p>{{ lecture.tldr }}</p>
    </section>

    <section
      v-for="section in lecture.outline"
      :id="`sec-${section.id}`"
      :key="section.id"
      class="lecture-section"
    >
      <div class="section-head">
        <h3>{{ section.title }}</h3>
        <button
          v-if="section.evidence.length > 0"
          type="button"
          class="locate-btn"
          @click="emit('locateEvidence', section.evidence[0]!)"
        >
          定位原文（第 {{ section.evidence[0]!.page }} 页）
        </button>
      </div>
      <p>{{ section.body }}</p>
      <div v-if="section.formula" class="formula-block">
        <!-- KaTeX 输出经 trust: false 禁止 HTML/URL 扩展 -->
        <!-- eslint-disable-next-line vue/no-v-html -->
        <div v-if="renderedFormula(section.formula).ok" class="formula-katex" v-html="renderedFormula(section.formula).html" />
        <pre v-else class="formula formula-fallback" data-testid="formula-fallback">{{ section.formula }}</pre>
        <p v-if="section.speech" class="formula-speech" data-testid="formula-speech">
          <strong>读法：</strong>{{ section.speech }}
        </p>
      </div>
    </section>

    <section v-if="lecture.workedExample" id="sec-example" class="lecture-section">
      <div class="section-head">
        <h3>例题</h3>
        <button
          v-if="lecture.workedExample.evidence.length > 0"
          type="button"
          class="locate-btn"
          @click="emit('locateEvidence', lecture.workedExample.evidence[0]!)"
        >
          定位原文（第 {{ lecture.workedExample.evidence[0]!.page }} 页）
        </button>
      </div>
      <p>{{ lecture.workedExample.stem }}</p>
      <ol>
        <li v-for="(step, idx) in lecture.workedExample.steps" :key="idx" class="example-step">
          <span>{{ step.text }}</span>
          <div v-if="step.formula" class="formula-block">
            <!-- eslint-disable-next-line vue/no-v-html -->
            <div v-if="renderedFormula(step.formula).ok" class="formula-katex" v-html="renderedFormula(step.formula).html" />
            <pre v-else class="formula formula-fallback" data-testid="formula-fallback">{{ step.formula }}</pre>
          </div>
        </li>
      </ol>
      <p><strong>答案：</strong>{{ lecture.workedExample.answer }}</p>
    </section>

    <section id="sec-pitfalls" class="lecture-section">
      <h3>常见误区</h3>
      <ul>
        <li v-for="(pitfall, idx) in lecture.pitfalls" :key="idx">{{ pitfall }}</li>
      </ul>
    </section>

    <section v-if="lecture.memoryHook" id="sec-hook" class="lecture-section">
      <h3>记忆锚点</h3>
      <p>{{ lecture.memoryHook }}</p>
    </section>

    <section id="sec-selfcheck" class="lecture-section">
      <h3>自检</h3>
      <ol>
        <li v-for="(question, idx) in lecture.selfCheck" :key="idx">{{ question }}</li>
      </ol>
    </section>
  </article>
</template>

<style scoped>
.placeholder {
  border: 1px dashed #d0d5dd;
  border-radius: 10px;
  padding: 16px;
  background: #f9fafb;
  color: #475467;
}
.error-placeholder {
  border-style: solid;
  border-color: #fecdca;
  background: #fef3f2;
  color: #b42318;
}
.placeholder-actions {
  display: flex;
  gap: 8px;
  margin-top: 8px;
}
.placeholder-actions button,
.locate-btn,
.glossary-btn {
  border: 1px solid #d0d5dd;
  border-radius: 6px;
  background: #fff;
  color: #344054;
  padding: 4px 10px;
  font-size: 12px;
  cursor: pointer;
}
.glossary-btn {
  margin-left: auto;
  border-color: #bfdbfe;
  background: #eff6ff;
  color: #1d4ed8;
}
.attribution {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: #667085;
}
.coverage-badge {
  border-radius: 999px;
  padding: 1px 8px;
  background: #ecfdf3;
  color: #027a48;
  font-size: 11px;
  font-weight: 600;
}
.coverage-badge.degraded {
  background: #fffaeb;
  color: #b54708;
}
.degraded-banner {
  margin-top: 8px;
  border: 1px solid #fedf89;
  border-radius: 8px;
  padding: 8px 12px;
  background: #fffaeb;
  color: #93370d;
  font-size: 13px;
  font-weight: 500;
}
.glossary-drawer {
  margin-top: 10px;
  border: 1px solid #bfdbfe;
  border-radius: 10px;
  padding: 12px;
  background: #f8fafc;
}
.drawer-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
  font-size: 13px;
}
.glossary-list {
  margin: 0;
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 4px 12px;
  font-size: 12px;
}
.glossary-list dt {
  font-weight: 600;
  color: #101828;
}
.glossary-list dd {
  margin: 0;
  color: #475467;
}
.lecture-section {
  padding: 12px 0;
  border-bottom: 1px solid #f2f4f7;
}
.lecture-section h3 {
  margin: 0 0 6px;
  font-size: 15px;
  color: #101828;
}
.section-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.formula-block {
  margin-top: 6px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  padding: 8px 10px;
  overflow-x: auto;
}
.formula-katex {
  overflow-x: auto;
}
.formula {
  margin: 0;
  font-size: 13px;
}
.formula-fallback {
  color: #93370d;
}
.formula-speech {
  margin: 6px 0 0;
  font-size: 12px;
  color: #475467;
}
.example-step {
  margin-bottom: 8px;
}
.muted {
  color: #667085;
  font-size: 12px;
}
</style>
