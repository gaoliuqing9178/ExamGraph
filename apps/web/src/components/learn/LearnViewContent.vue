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

import type { QuizQuestionProjection } from '../../api/client.js';
import LectureView from './LectureView.vue';
import PracticeView, {
  type InlineSummaryInfo,
  type SelfcheckSummaryInfo,
} from './PracticeView.vue';

defineProps<{
  courseId: string;
  nodeId: string;
  node: KnowledgeNode | null;
  activeView: LearnView;
  lecture: Lecture | null;
  lectureStatus: 'loading' | 'ready' | 'pending' | 'error';
  lectureError?: string;
  lectureGeneratedAt: string | null;
  audioAsset: AudioAsset | null;
  audioStatus: 'loading' | 'ready' | 'pending' | 'missing' | 'error';
  audioMs: number;
  diagramSpec: DiagramSpec | null;
  diagramStatus: 'loading' | 'ready' | 'pending' | 'missing' | 'error';
  docPage: DocPage | null;
  docPageStatus: 'idle' | 'loading' | 'ready' | 'missing' | 'error';
  docPageError?: string;
  highlightedBlocks: readonly string[];
  quizItems: readonly QuizQuestionProjection[];
  quizError?: string;
  inlineSummary: InlineSummaryInfo | null;
  selfcheckSummary: SelfcheckSummaryInfo | null;
  isDone: boolean;
  busy: boolean;
}>();

const emit = defineEmits<{
  locateEvidence: [ev: Evidence];
  openEvidenceDrawer: [];
  updateAudioMs: [ms: number];
  switchView: [view: LearnView];
  retryLecture: [];
  retrySource: [];
  retryQuiz: [];
  inlineCompleted: [payload: { correctCount: number; totalCount: number }];
  resetInline: [];
  selfcheckCompleted: [payload: { passed: boolean }];
  selfcheckSkipped: [];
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
      <LectureView
        :node="node"
        :lecture="lecture"
        :lecture-status="lectureStatus"
        :lecture-error="lectureError ?? ''"
        :generated-at="lectureGeneratedAt"
        @locate-evidence="emit('locateEvidence', $event)"
        @switch-view="emit('switchView', $event)"
        @retry-lecture="emit('retryLecture')"
      />
    </template>

    <template v-else-if="activeView === 'listen'">
      <section class="listen-panel" data-testid="listen-panel">
        <div v-if="audioStatus === 'ready' && audioAsset !== null" class="audio-status ready">
          音频已就绪（总时长 {{ Math.round(audioAsset.durationMs / 1000) }} 秒，播放器由 WEB-12 接入）
        </div>
        <div v-else class="placeholder" data-testid="listen-placeholder">
          <p>
            {{
              audioStatus === 'error'
                ? '音频加载失败（可能触发限流），可稍后重试或继续阅读讲义。'
                : audioStatus === 'pending'
                  ? '音频生成中，可先阅读下方讲义或切换原页/练习。'
                  : '音频尚未就绪（可继续阅读讲义或练习）。'
            }}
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
        <div v-else-if="diagramStatus === 'error'" class="placeholder error-placeholder" role="alert" data-testid="diagram-error">
          <p>图表加载失败（可能触发限流），可稍后重试或继续阅读讲义。</p>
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
        <div v-if="docPageStatus === 'error'" class="placeholder error-placeholder" role="alert" data-testid="source-error">
          <p><strong>原页加载失败</strong>：{{ docPageError || '请稍后重试。' }}</p>
          <button type="button" class="locate-btn" data-testid="source-retry" @click="emit('retrySource')">
            重试加载原页
          </button>
        </div>
        <div v-else-if="docPageStatus === 'idle' || docPageStatus === 'loading'" class="placeholder">正在加载原页内容…</div>
        <div v-else-if="docPageStatus === 'missing' || docPage === null" class="placeholder" data-testid="source-placeholder">
          <p>暂无原页布局数据（PDF.js 证据框由 WEB-15 接入）。</p>
          <p v-if="node !== null">{{ node.summary }}</p>
        </div>
        <div v-else class="source-blocks">
          <div class="section-head">
            <h3>课件原页 · 第 {{ docPage.page }} 页（{{ docPage.docId }}）</h3>
            <button
              type="button"
              class="locate-btn"
              data-testid="source-open-drawer"
              @click="emit('openEvidenceDrawer')"
            >
              打开 PDF 证据抽屉
            </button>
          </div>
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
      <div v-if="quizError" class="placeholder error-placeholder" role="alert" data-testid="quiz-error">
        <p><strong>练习加载失败</strong>：{{ quizError }}</p>
        <button type="button" class="locate-btn" data-testid="quiz-retry" @click="emit('retryQuiz')">
          重试加载练习
        </button>
      </div>
      <PracticeView
        :course-id="courseId"
        :node-id="nodeId"
        :node="node"
        :quiz-items="quizItems"
        :open-self-checks="lecture?.selfCheck ?? []"
        :inline-summary="inlineSummary"
        :selfcheck-summary="selfcheckSummary"
        :is-done="isDone"
        :busy="busy"
        :hide-inline-empty="Boolean(quizError)"
        @inline-completed="emit('inlineCompleted', $event)"
        @reset-inline="emit('resetInline')"
        @selfcheck-completed="emit('selfcheckCompleted', $event)"
        @selfcheck-skipped="emit('selfcheckSkipped')"
      />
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
