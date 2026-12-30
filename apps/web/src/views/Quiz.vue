<script setup lang="ts">
import { initializeFromQuiz } from '@examgraph/engine';
import type { CourseGraph } from '@examgraph/schema';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { RouterLink, useRoute } from 'vue-router';

import type { GradeResponse, QuizQuestionProjection } from '../api/client.js';
import { getApiClient } from '../api/client.js';
import {
  MANUAL_COLORS,
  MANUAL_COLOR_ORDER,
  aggregateNodeResults,
  buildManualNodeStates,
  groupQuizByChapter,
  type ManualColor,
} from '../lib/quiz.js';

const route = useRoute();
const courseId = computed(() => String(route.params.id ?? ''));
const routeParamsText = computed(() =>
  JSON.stringify({
    id: route.params.id ?? null,
    jobId: route.params.jobId ?? null,
    nodeId: route.params.nodeId ?? null,
  }),
);

const graph = ref<CourseGraph | null>(null);
const questions = ref<QuizQuestionProjection[]>([]);
const loading = ref(true);
const loadError = ref('');
const chapterIndex = ref(0);
const answers = ref<Record<string, string>>({});
const results = ref<Record<string, GradeResponse>>({});
const grading = ref(false);
const gradeError = ref('');
const manualPanelOpen = ref(false);
const chapterColors = ref<Record<string, ManualColor>>({});
const manualSaving = ref(false);
const manualError = ref('');
const manualSaved = ref(false);
const finalizing = ref(false);
const finalizeError = ref('');
const completed = ref(false);

const startedAt = Date.now();
const elapsedSeconds = ref(0);
let timer: ReturnType<typeof setInterval> | null = null;

const chapterGroups = computed(() =>
  groupQuizByChapter(questions.value, graph.value?.chapters ?? []),
);
const currentGroup = computed(() => chapterGroups.value[chapterIndex.value] ?? null);
const currentQuestions = computed(() => currentGroup.value?.questions ?? []);
const totalQuestions = computed(() => questions.value.length);
const gradedCount = computed(
  () => questions.value.filter((question) => results.value[question.id] !== undefined).length,
);
const remainingCount = computed(() => totalQuestions.value - gradedCount.value);
const progressPercent = computed(() =>
  totalQuestions.value === 0 ? 0 : (gradedCount.value / totalQuestions.value) * 100,
);
const currentChapterGraded = computed(
  () =>
    currentQuestions.value.length > 0 &&
    currentQuestions.value.every((question) => results.value[question.id] !== undefined),
);
const canSubmitChapter = computed(
  () =>
    !grading.value &&
    currentQuestions.value.length > 0 &&
    currentQuestions.value.some((question) => results.value[question.id] === undefined) &&
    currentQuestions.value.every(
      (question) =>
        results.value[question.id] !== undefined ||
        String(answers.value[question.id] ?? '').trim() !== '',
    ),
);
const isLastChapter = computed(() => chapterIndex.value >= chapterGroups.value.length - 1);
const allGraded = computed(
  () => totalQuestions.value > 0 && gradedCount.value === totalQuestions.value,
);
const chaptersWithNodes = computed(() => {
  const current = graph.value;
  if (current === null) return [];
  return [...current.chapters]
    .sort((a, b) => a.order - b.order)
    .filter((chapter) => current.nodes.some((node) => node.chapterId === chapter.id));
});

const isSampledDiagnostic = computed(
  () =>
    graph.value !== null &&
    chapterGroups.value.length > 0 &&
    chapterGroups.value.length < chaptersWithNodes.value.length,
);

const elapsedText = computed(() => formatElapsed(elapsedSeconds.value));

function formatElapsed(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function loadData(): Promise<void> {
  loading.value = true;
  loadError.value = '';
  try {
    const client = getApiClient();
    const [loadedGraph, loadedQuestions] = await Promise.all([
      client.getGraph(courseId.value),
      client.getQuiz(courseId.value, { usage: 'diagnostic' }),
    ]);
    graph.value = loadedGraph;
    questions.value = loadedQuestions;
    const colors: Record<string, ManualColor> = {};
    for (const chapter of loadedGraph.chapters) colors[chapter.id] = 'red';
    chapterColors.value = colors;
    if (loadedQuestions.length === 0) manualPanelOpen.value = true;
  } catch (error) {
    loadError.value = errorMessage(error);
  } finally {
    loading.value = false;
  }
}

async function submitChapter(): Promise<void> {
  if (!canSubmitChapter.value) return;
  grading.value = true;
  gradeError.value = '';
  try {
    const client = getApiClient();
    for (const item of currentQuestions.value) {
      if (results.value[item.id] !== undefined) continue;
      const answer = String(answers.value[item.id] ?? '').trim();
      const response = await client.grade(item.id, answer);
      results.value = { ...results.value, [item.id]: response };
    }
  } catch (error) {
    gradeError.value = errorMessage(error);
  } finally {
    grading.value = false;
  }
}

function nextChapter(): void {
  if (!currentChapterGraded.value || isLastChapter.value) return;
  chapterIndex.value += 1;
}

async function finishQuiz(): Promise<void> {
  if (!allGraded.value || graph.value === null || finalizing.value) return;
  finalizing.value = true;
  finalizeError.value = '';
  try {
    const nodeResults = aggregateNodeResults(questions.value, results.value);
    const hardEdges = graph.value.edges
      .filter((edge) => edge.type === 'hard')
      .map((edge) => ({ source: edge.source, target: edge.target }));
    const nodeStates = initializeFromQuiz({
      nodes: graph.value.nodes.map((node) => ({ id: node.id, chapterId: node.chapterId })),
      results: nodeResults,
      hardEdges,
      at: new Date().toISOString(),
    });
    await getApiClient().saveState(courseId.value, { nodeStates });
    completed.value = true;
  } catch (error) {
    finalizeError.value = errorMessage(error);
  } finally {
    finalizing.value = false;
  }
}

function setAllColor(color: ManualColor): void {
  const next: Record<string, ManualColor> = { ...chapterColors.value };
  for (const chapter of chaptersWithNodes.value) next[chapter.id] = color;
  chapterColors.value = next;
}

async function confirmManual(): Promise<void> {
  if (graph.value === null || manualSaving.value) return;
  manualSaving.value = true;
  manualError.value = '';
  try {
    const nodeStates = buildManualNodeStates(
      graph.value.nodes,
      chapterColors.value,
      new Date().toISOString(),
    );
    await getApiClient().saveState(courseId.value, { nodeStates });
    manualSaved.value = true;
  } catch (error) {
    manualError.value = errorMessage(error);
  } finally {
    manualSaving.value = false;
  }
}

onMounted(() => {
  timer = setInterval(() => {
    elapsedSeconds.value = Math.floor((Date.now() - startedAt) / 1000);
  }, 1000);
  void loadData();
});

onUnmounted(() => {
  if (timer !== null) clearInterval(timer);
});
</script>

<template>
  <section class="quiz" data-testid="route-view" data-route="quiz">
    <pre hidden data-testid="route-params">{{ routeParamsText }}</pre>
    <header class="quiz-header">
      <div>
        <h1>微测</h1>
        <p class="lead">每章 2–3 题，约 3–5 分钟；只看题目答题，判分与解析由服务端返回。</p>
      </div>
      <div class="header-meta">
        <span class="timer">用时 <span data-testid="quiz-timer">{{ elapsedText }}</span></span>
        <button type="button" class="skip-button" data-testid="skip-quiz" @click="manualPanelOpen = true">
          跳过微测，手动初始化
        </button>
      </div>
    </header>

    <p v-if="loading" data-testid="quiz-loading">正在加载微测题…</p>
    <p v-if="loadError !== ''" class="error" role="alert" data-testid="load-error">{{ loadError }}</p>

    <p v-if="!loading && loadError === '' && isSampledDiagnostic" class="sample-notice" data-testid="diagnostic-sample-notice">
      本次抽样 {{ chapterGroups.length }} 章（共 {{ totalQuestions }} 道客观题），未覆盖全部
      {{ chaptersWithNodes.length }} 章；开放自检题不计入客观题数量。
    </p>

    <div v-if="!loading && loadError === ''" class="progress-panel">
      <div class="progress-head">
        <span>进度</span>
        <span data-testid="quiz-progress-text">已答 {{ gradedCount }} / {{ totalQuestions }}</span>
        <span data-testid="remaining-count">剩余 {{ remainingCount }} 题</span>
      </div>
      <div
        class="progress-track"
        role="progressbar"
        aria-label="微测进度"
        aria-valuemin="0"
        :aria-valuemax="totalQuestions"
        :aria-valuenow="gradedCount"
        data-testid="quiz-progress"
      >
        <div class="progress-fill" :style="{ width: `${progressPercent}%` }" />
      </div>
      <ol v-if="chapterGroups.length > 0" class="chapter-overview">
        <li
          v-for="(group, index) in chapterGroups"
          :key="group.chapterId"
          class="chapter-chip"
          :class="{ active: index === chapterIndex, done: group.questions.every((item) => results[item.id] !== undefined) }"
          data-testid="chapter-group"
          :data-chapter-id="group.chapterId"
          :data-question-count="group.questions.length"
        >
          <span>{{ group.chapterTitle }}</span>
          <span class="count">{{ group.questions.length }} 题</span>
        </li>
      </ol>
    </div>

    <p v-if="!loading && questions.length === 0 && loadError === ''" class="empty" data-testid="quiz-empty">
      暂无诊断微测题，可直接跳过并手动初始化掌握度。
    </p>

    <section
      v-if="!loading && loadError === '' && currentGroup !== null && !completed"
      class="chapter-screen"
      data-testid="chapter-screen"
      :data-chapter-id="currentGroup.chapterId"
    >
      <h2 data-testid="current-chapter-title">{{ currentGroup.chapterTitle }}</h2>
      <article
        v-for="item in currentQuestions"
        :key="item.id"
        class="question-card"
        data-testid="quiz-question"
        :data-question-id="item.id"
        :data-qtype="item.qtype"
      >
        <div class="question-head">
          <span class="question-stem">{{ item.stem }}</span>
          <span class="tier">{{ item.trustTier }}</span>
        </div>

        <div v-if="item.qtype === 'single_choice'" class="options">
          <label v-for="option in item.options ?? []" :key="option.key" class="option">
            <input
              v-model="answers[item.id]"
              type="radio"
              :name="`answer-${item.id}`"
              :value="option.key"
              :disabled="results[item.id] !== undefined"
              :data-testid="`option-${item.id}-${option.key}`"
            />
            <span>{{ option.key }}. {{ option.text }}</span>
          </label>
        </div>

        <div v-else-if="item.qtype === 'true_false'" class="options">
          <label class="option">
            <input
              v-model="answers[item.id]"
              type="radio"
              :name="`answer-${item.id}`"
              value="true"
              :disabled="results[item.id] !== undefined"
              :data-testid="`option-${item.id}-true`"
            />
            <span>正确</span>
          </label>
          <label class="option">
            <input
              v-model="answers[item.id]"
              type="radio"
              :name="`answer-${item.id}`"
              value="false"
              :disabled="results[item.id] !== undefined"
              :data-testid="`option-${item.id}-false`"
            />
            <span>错误</span>
          </label>
        </div>

        <div v-else class="numeric-answer">
          <label>
            答案：
            <input
              v-model="answers[item.id]"
              type="text"
              inputmode="decimal"
              placeholder="请输入数值"
              :disabled="results[item.id] !== undefined"
              :data-testid="`numeric-input-${item.id}`"
            />
          </label>
        </div>

        <div
          v-if="results[item.id] !== undefined"
          class="grade-result"
          :class="results[item.id]?.correct === true ? 'correct' : 'wrong'"
          data-testid="grade-result"
        >
          <strong>{{ results[item.id]?.correct === true ? '回答正确' : '回答错误' }}</strong>
          <p data-testid="grade-explanation">{{ results[item.id]?.explanation }}</p>
        </div>
      </article>

      <p v-if="gradeError !== ''" class="error" role="alert" data-testid="grade-error">
        {{ gradeError }}
      </p>

      <div class="chapter-actions">
        <button
          v-if="!currentChapterGraded"
          type="button"
          class="primary"
          :disabled="!canSubmitChapter"
          data-testid="submit-chapter"
          @click="submitChapter"
        >
          {{ grading ? '判分中…' : '提交本章答案' }}
        </button>
        <button
          v-else-if="!isLastChapter"
          type="button"
          class="primary"
          data-testid="next-chapter"
          @click="nextChapter"
        >
          下一章
        </button>
      </div>
    </section>

    <section v-if="allGraded && !completed && loadError === ''" class="finish-panel">
      <p v-if="finalizeError !== ''" class="error" role="alert" data-testid="finalize-error">
        {{ finalizeError }}
      </p>
      <button
        type="button"
        class="primary"
        :disabled="finalizing"
        data-testid="finish-quiz"
        @click="finishQuiz"
      >
        {{ finalizing ? '计算并写入掌握度…' : '完成微测并初始化掌握度' }}
      </button>
    </section>

    <section v-if="completed" class="complete-panel" data-testid="quiz-complete">
      <h2>微测完成</h2>
      <p>
        已按 ENGINE-08 初始化并写入 {{ graph?.nodes.length ?? 0 }} 个节点的掌握度； 总用时
        <span data-testid="quiz-elapsed">{{ elapsedText }}</span>。
      </p>
      <RouterLink :to="{ name: 'plan', params: { id: courseId } }">进入今日计划</RouterLink>
    </section>

    <section v-if="manualPanelOpen && graph !== null" class="manual-panel" data-testid="manual-panel">
      <h2>手动初始化掌握度</h2>
      <p class="hint">
        跳过微测时，为每章选择颜色：红 0.15 / 黄 0.55 / 绿 0.90，写入
        `source='manual'`，不受硬先修上限影响。
      </p>
      <div class="quick-colors">
        <button type="button" data-testid="manual-set-all-red" @click="setAllColor('red')">全部设为红</button>
        <button type="button" data-testid="manual-set-all-yellow" @click="setAllColor('yellow')">
          全部设为黄
        </button>
        <button type="button" data-testid="manual-set-all-green" @click="setAllColor('green')">
          全部设为绿
        </button>
      </div>
      <div
        v-for="chapter in chaptersWithNodes"
        :key="chapter.id"
        class="manual-chapter"
        data-testid="manual-chapter"
        :data-chapter-id="chapter.id"
      >
        <strong>{{ chapter.title }}</strong>
        <div class="manual-options">
          <label v-for="color in MANUAL_COLOR_ORDER" :key="color" class="option">
            <input
              v-model="chapterColors[chapter.id]"
              type="radio"
              :name="`manual-${chapter.id}`"
              :value="color"
              :disabled="manualSaving"
              :data-testid="`manual-color-${chapter.id}-${color}`"
            />
            <span>
              {{ MANUAL_COLORS[color].label }}（p={{ MANUAL_COLORS[color].p }}，{{
                MANUAL_COLORS[color].description
              }}）
            </span>
          </label>
        </div>
      </div>
      <p v-if="manualError !== ''" class="error" role="alert" data-testid="manual-error">
        {{ manualError }}
      </p>
      <p v-if="manualSaved" class="success" data-testid="manual-saved">
        已写入手动初始化（source=manual）。
      </p>
      <div class="manual-actions">
        <button
          type="button"
          class="primary"
          :disabled="manualSaving"
          data-testid="manual-confirm"
          @click="confirmManual"
        >
          {{ manualSaving ? '写入中…' : '确认手动初始化' }}
        </button>
      </div>
    </section>
  </section>
</template>

<style scoped>
.quiz {
  max-width: 52rem;
  display: flex;
  flex-direction: column;
  gap: 16px;
  font-family:
    system-ui,
    -apple-system,
    'PingFang SC',
    'Microsoft YaHei',
    sans-serif;
}
.quiz-header {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}
.lead {
  color: #475467;
  margin: 4px 0 0;
  font-size: 13px;
}
.sample-notice {
  margin: 0;
  padding: 8px 12px;
  border-radius: 8px;
  border: 1px solid #fec84b;
  background: #fffaeb;
  color: #93370d;
  font-size: 13px;
}
.header-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.timer {
  font-variant-numeric: tabular-nums;
  color: #344054;
  font-size: 13px;
}
.skip-button,
.quick-colors button,
.manual-actions button,
.chapter-actions button,
.finish-panel button {
  font: inherit;
  padding: 7px 14px;
  border-radius: 8px;
  border: 1px solid #d0d5dd;
  background: #fff;
  cursor: pointer;
}
.primary {
  background: #2f6fed !important;
  border-color: #2f6fed !important;
  color: #fff;
}
button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.progress-panel,
.chapter-screen,
.finish-panel,
.complete-panel,
.manual-panel {
  border: 1px solid #e4e7ec;
  border-radius: 10px;
  padding: 12px 16px;
}
.progress-head {
  display: flex;
  gap: 12px;
  font-size: 13px;
  color: #344054;
  margin-bottom: 6px;
}
.progress-track {
  height: 8px;
  border-radius: 999px;
  background: #eef2f7;
  overflow: hidden;
}
.progress-fill {
  height: 100%;
  background: #2f6fed;
  transition: width 0.15s ease;
}
.chapter-overview {
  list-style: none;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 10px 0 0;
  padding: 0;
}
.chapter-chip {
  display: inline-flex;
  gap: 6px;
  font-size: 12px;
  border: 1px solid #e4e7ec;
  border-radius: 999px;
  padding: 3px 10px;
  color: #475467;
}
.chapter-chip.active {
  border-color: #2f6fed;
  color: #1d4ed8;
  background: #eef4ff;
}
.chapter-chip.done {
  background: #eefaf2;
  border-color: #b7e4c7;
  color: #067647;
}
.chapter-screen h2 {
  margin: 0 0 12px;
  font-size: 17px;
}
.question-card {
  border: 1px solid #eef2f7;
  border-radius: 8px;
  padding: 12px;
  margin-bottom: 10px;
}
.question-head {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 8px;
}
.question-stem {
  font-weight: 600;
}
.tier {
  font-size: 11px;
  color: #667085;
}
.options {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.option {
  display: flex;
  gap: 8px;
  align-items: baseline;
  font-size: 14px;
  cursor: pointer;
}
.numeric-answer input {
  font: inherit;
  padding: 6px 10px;
  border: 1px solid #d0d5dd;
  border-radius: 6px;
  width: 10rem;
}
.grade-result {
  margin-top: 10px;
  padding: 8px 10px;
  border-radius: 6px;
  font-size: 13px;
}
.grade-result.correct {
  background: #eefaf2;
  color: #067647;
}
.grade-result.wrong {
  background: #fef3f2;
  color: #b42318;
}
.grade-result p {
  margin: 4px 0 0;
  color: #344054;
}
.chapter-actions,
.finish-panel,
.manual-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 8px;
}
.finish-panel {
  border-style: dashed;
}
.complete-panel {
  background: #eefaf2;
  border-color: #b7e4c7;
}
.complete-panel h2 {
  margin: 0 0 6px;
  font-size: 17px;
}
.hint {
  color: #475467;
  font-size: 13px;
}
.error {
  color: #d92d20;
  font-size: 13px;
}
.success {
  color: #067647;
  font-size: 13px;
}
.empty {
  color: #475467;
}
.quick-colors {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}
.manual-chapter {
  border-top: 1px dashed #eef2f7;
  padding: 10px 0;
}
.manual-options {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 6px;
}
</style>
