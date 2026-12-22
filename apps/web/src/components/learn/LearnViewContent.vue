<script setup lang="ts">
import type {
  AudioAsset,
  DiagramSpec,
  DocPage,
  Evidence,
  KnowledgeNode,
  LearnView,
  Lecture,
} from '@examgraph/schema';
import { RouterLink } from 'vue-router';

import type { QuizQuestionProjection } from '../../api/client.js';
import { formatSourceCoverageBadge } from '../../lib/learn.js';

defineProps<{
  courseId: string;
  nodeId: string;
  node: KnowledgeNode | null;
  activeView: LearnView;
  lecture: Lecture | null;
  lectureStatus: 'loading' | 'ready' | 'pending';
  audioAsset: AudioAsset | null;
  audioStatus: 'loading' | 'ready' | 'pending' | 'missing';
  audioMs: number;
  diagramSpec: DiagramSpec | null;
  diagramStatus: 'loading' | 'ready' | 'pending' | 'missing';
  docPage: DocPage | null;
  docPageStatus: 'loading' | 'ready' | 'missing';
  highlightedBlocks: readonly string[];
  quizItems: readonly QuizQuestionProjection[];
}>();

const emit = defineEmits<{
  locateEvidence: [ev: Evidence];
  updateAudioMs: [ms: number];
  switchView: [view: LearnView];
}>();

function handleAudioInput(event: Event): void {
  const value = Number((event.target as HTMLInputElement).value);
  if (Number.isFinite(value) && value >= 0) emit('updateAudioMs', Math.round(value));
}
</script>

<template>
  <div
    class="learn-content"
    data-testid="learn-content"
    :data-active-view="activeView"
    :data-node-id="nodeId"
  >
    <template v-if="activeView === 'lecture'">
      <div v-if="lectureStatus === 'loading' || lectureStatus === 'pending'" class="placeholder" data-testid="lecture-placeholder">
        <p><strong>讲义生成中</strong>，可先切换至「原页」或「练习」继续学习。</p>
        <div class="placeholder-actions">
          <button type="button" @click="emit('switchView', 'source')">查看原页</button>
          <button type="button" @click="emit('switchView', 'practice')">开始练习</button>
        </div>
      </div>
      <article v-else-if="lecture !== null" class="lecture-article">
        <div class="attribution">
          <span>AI 生成讲义 · 请结合原页核对</span>
          <span
            v-if="formatSourceCoverageBadge(lecture) !== null"
            class="coverage-badge"
            :class="{ degraded: formatSourceCoverageBadge(lecture)!.degraded }"
            data-testid="lecture-coverage"
          >
            {{ formatSourceCoverageBadge(lecture)!.text }}
          </span>
        </div>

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
          <pre v-if="section.formula" class="formula">{{ section.formula }}</pre>
        </section>

        <section v-if="lecture.workedExample" id="sec-example" class="lecture-section">
          <h3>例题</h3>
          <p>{{ lecture.workedExample.stem }}</p>
          <ol>
            <li v-for="(step, idx) in lecture.workedExample.steps" :key="idx">
              {{ step.text }}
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

    <template v-else-if="activeView === 'listen'">
      <section class="listen-panel" data-testid="listen-panel">
        <div v-if="audioStatus === 'ready' && audioAsset !== null" class="audio-status ready">
          音频已就绪（总时长 {{ Math.round(audioAsset.durationMs / 1000) }} 秒，播放器由 WEB-12 接入）
        </div>
        <div v-else class="placeholder" data-testid="listen-placeholder">
          <p>
            {{ audioStatus === 'pending' ? '音频生成中，可先阅读下方讲义或切换原页/练习。' : '音频尚未就绪（可继续阅读讲义或练习）。' }}
          </p>
        </div>

        <label class="audio-pos-control">
          <span>播放位置（毫秒）：{{ audioMs }} ms</span>
          <input
            type="number"
            min="0"
            step="500"
            :value="audioMs"
            data-testid="audio-position-ms"
            @input="handleAudioInput"
            @change="handleAudioInput"
          />
        </label>

        <div v-if="lecture !== null" class="sync-lecture">
          <h3>对应讲义原文（§8.3）</h3>
          <p>{{ lecture.tldr }}</p>
          <p v-for="sec in lecture.outline" :key="sec.id">
            <strong>{{ sec.title }}：</strong>{{ sec.body }}
          </p>
        </div>
      </section>
    </template>

    <template v-else-if="activeView === 'diagram'">
      <section class="diagram-panel" data-testid="diagram-panel">
        <div v-if="diagramStatus === 'loading' || diagramStatus === 'pending'" class="placeholder" data-testid="diagram-placeholder">
          <p>图表生成中，可先阅读讲义或查看原页（完整画布由 WEB-13 接入）。</p>
        </div>
        <div v-else-if="diagramStatus === 'missing' || diagramSpec === null" class="placeholder" data-testid="diagram-placeholder">
          <p>当前节点暂无图表（可继续阅读讲义、原页或练习）。</p>
        </div>
        <div v-else class="diagram-ready">
          <div class="attribution">
            <span>AI 生成图表 · {{ diagramSpec.kind }}</span>
            <span v-if="diagramSpec.status === 'degraded'" class="coverage-badge degraded">
              精简版
            </span>
          </div>
          <p v-if="diagramSpec.status === 'degraded'" class="muted">
            这张图的部分内容未能在原文中找到依据，已退化为文字版：
          </p>
          <ul class="step-list">
            <li v-for="dNode in diagramSpec.nodes" :key="dNode.id">{{ dNode.label }}</li>
          </ul>
        </div>
      </section>
    </template>

    <template v-else-if="activeView === 'source'">
      <section class="source-panel" data-testid="source-panel">
        <div v-if="docPageStatus === 'loading'" class="placeholder">正在加载原页内容…</div>
        <div v-else-if="docPageStatus === 'missing' || docPage === null" class="placeholder" data-testid="source-placeholder">
          <p>暂无原页布局数据（PDF.js 证据框由 WEB-15 接入）。</p>
          <p v-if="node !== null">{{ node.summary }}</p>
        </div>
        <div v-else class="source-blocks">
          <h3>课件原页 · 第 {{ docPage.page }} 页（{{ docPage.docId }}）</h3>
          <p v-if="!docPage.hasTextLayer" class="muted">该页无文本层，已定位到整页。</p>
          <div
            v-for="block in docPage.blocks"
            :key="block.id"
            class="source-block"
            :class="{ highlighted: highlightedBlocks.includes(block.id) }"
            :data-block-id="block.id"
          >
            <span class="block-id">{{ block.id }}</span>
            <p>{{ block.text }}</p>
          </div>
        </div>
      </section>
    </template>

    <template v-else>
      <section class="practice-panel" data-testid="practice-panel">
        <h3>节点练习（{{ node?.title ?? nodeId }}）</h3>
        <div v-if="quizItems.length === 0" class="placeholder" data-testid="practice-placeholder">
          <p>当前节点暂无客观题（可前往课程诊断微测或标记完成）。</p>
          <RouterLink :to="`/c/${encodeURIComponent(courseId)}/quiz`">前往诊断微测</RouterLink>
        </div>
        <ol v-else class="quiz-list">
          <li v-for="item in quizItems" :key="item.id" class="quiz-item">
            <span class="quiz-tier">{{ item.trustTier }}</span>
            <p>{{ item.stem }}</p>
          </li>
        </ol>
        <p class="muted">完整答题与即时判分交互由 WEB-09 接入。</p>
      </section>
    </template>
  </div>
</template>

<style scoped>
.learn-content {
  display: flex;
  flex-direction: column;
  gap: 12px;
  font-size: 14px;
  line-height: 1.65;
  color: #1d2939;
}
.placeholder {
  border: 1px dashed #d0d5dd;
  border-radius: 10px;
  padding: 16px;
  background: #f9fafb;
  color: #475467;
}
.placeholder-actions {
  display: flex;
  gap: 8px;
  margin-top: 8px;
}
.placeholder-actions button,
.locate-btn {
  border: 1px solid #d0d5dd;
  border-radius: 6px;
  background: #fff;
  color: #344054;
  padding: 4px 10px;
  font-size: 12px;
  cursor: pointer;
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
.formula {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  padding: 8px 10px;
  overflow-x: auto;
  font-size: 13px;
}
.audio-status.ready {
  border: 1px solid #abefc6;
  background: #ecfdf3;
  color: #067647;
  border-radius: 8px;
  padding: 10px 12px;
  font-size: 13px;
}
.audio-pos-control {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 13px;
  color: #344054;
}
.audio-pos-control input {
  width: 140px;
  border: 1px solid #d0d5dd;
  border-radius: 6px;
  padding: 4px 8px;
}
.sync-lecture {
  border-top: 1px solid #e4e7ec;
  padding-top: 10px;
}
.source-block {
  border: 1px solid #e4e7ec;
  border-radius: 8px;
  padding: 8px 10px;
  margin-bottom: 8px;
  background: #fff;
}
.source-block.highlighted {
  border-color: #2563eb;
  background: #eff6ff;
}
.block-id {
  font-size: 11px;
  color: #667085;
}
.source-block p {
  margin: 4px 0 0;
}
.quiz-list {
  margin: 0;
  padding-left: 18px;
}
.quiz-item {
  margin-bottom: 10px;
}
.quiz-tier {
  font-size: 11px;
  color: #667085;
}
.muted {
  color: #667085;
  font-size: 12px;
}
</style>
