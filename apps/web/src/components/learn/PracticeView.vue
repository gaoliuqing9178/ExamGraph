<script setup lang="ts">
import { displayMastery } from '@examgraph/engine';
import type { KnowledgeNode } from '@examgraph/schema';
import { computed, ref, watch } from 'vue';
import { RouterLink } from 'vue-router';

import {
  getApiClient,
  type GradeResponse,
  type QuizQuestionProjection,
} from '../../api/client.js';
import {
  buildGradePayload,
  partitionQuizItems,
  trustTierLabel,
} from '../../lib/practice.js';

export interface InlineSummaryInfo {
  correctCount: number;
  totalCount: number;
  accuracy: number;
  previousP: number;
  nextP: number;
}

export interface SelfcheckSummaryInfo {
  passed: boolean;
  previousP: number;
  nextP: number;
  replanned: boolean;
}

const props = defineProps<{
  courseId: string;
  nodeId: string;
  node: KnowledgeNode | null;
  quizItems: readonly QuizQuestionProjection[];
  openSelfChecks: readonly string[];
  inlineSummary: InlineSummaryInfo | null;
  selfcheckSummary: SelfcheckSummaryInfo | null;
  isDone: boolean;
  busy: boolean;
  hideInlineEmpty?: boolean;
}>();

const emit = defineEmits<{
  inlineCompleted: [payload: { correctCount: number; totalCount: number }];
  resetInline: [];
  selfcheckCompleted: [payload: { passed: boolean }];
  selfcheckSkipped: [];
}>();

const answers = ref<Record<string, string>>({});
const results = ref<Record<string, GradeResponse>>({});
const gradingId = ref<string | null>(null);
const gradeError = ref('');
const inlineSettled = ref(false);
const selfcheckSettled = ref(false);
const selfcheckSkipped = ref(false);
const checkedOpen = ref<Record<number, boolean>>({});

const partitioned = computed(() => partitionQuizItems(props.quizItems));
const inlineItems = computed(() => partitioned.value.inline);
const selfcheckItems = computed(() => partitioned.value.selfcheck);

function resetAll(): void {
  answers.value = {};
  results.value = {};
  gradingId.value = null;
  gradeError.value = '';
  inlineSettled.value = false;
  selfcheckSettled.value = false;
  selfcheckSkipped.value = false;
  checkedOpen.value = {};
}

watch(() => props.nodeId, resetAll);

function canSubmit(itemId: string): boolean {
  if (gradingId.value !== null || results.value[itemId] !== undefined) return false;
  return String(answers.value[itemId] ?? '').trim() !== '';
}

function checkInlineSettled(): void {
  if (inlineSettled.value || inlineItems.value.length === 0) return;
  if (!inlineItems.value.every((item) => results.value[item.id] !== undefined)) return;
  inlineSettled.value = true;
  const correctCount = inlineItems.value.filter(
    (item) => results.value[item.id]?.correct === true,
  ).length;
  emit('inlineCompleted', { correctCount, totalCount: inlineItems.value.length });
}

function checkSelfcheckSettled(): void {
  if (selfcheckSettled.value || selfcheckSkipped.value || selfcheckItems.value.length === 0) return;
  if (!selfcheckItems.value.every((item) => results.value[item.id] !== undefined)) return;
  selfcheckSettled.value = true;
  const passed = selfcheckItems.value.every(
    (item) => results.value[item.id]?.correct === true,
  );
  emit('selfcheckCompleted', { passed });
}

async function submitQuestion(item: QuizQuestionProjection, group: 'inline' | 'selfcheck'): Promise<void> {
  if (!canSubmit(item.id)) return;
  gradingId.value = item.id;
  gradeError.value = '';
  try {
    // AC2：仅提交 { itemId, answer }，严禁包含任何答案键
    const payload = buildGradePayload(item.id, String(answers.value[item.id] ?? ''));
    const res = await getApiClient().grade(payload.itemId, payload.answer);
    results.value = { ...results.value, [item.id]: res };
    if (group === 'inline') checkInlineSettled();
    else checkSelfcheckSettled();
  } catch (error) {
    gradeError.value = error instanceof Error ? error.message : String(error);
  } finally {
    gradingId.value = null;
  }
}

function redoInline(): void {
  const nextAnswers = { ...answers.value };
  const nextResults = { ...results.value };
  for (const item of inlineItems.value) {
    delete nextAnswers[item.id];
    delete nextResults[item.id];
  }
  answers.value = nextAnswers;
  results.value = nextResults;
  inlineSettled.value = false;
  gradeError.value = '';
  emit('resetInline');
}

function skipSelfcheck(): void {
  selfcheckSkipped.value = true;
  emit('selfcheckSkipped');
}

function pctText(ratio: number): string {
  return `${Math.round(ratio * 100)}%`;
}
</script>

<template>
  <section class="practice-panel" data-testid="practice-panel">
    <h3>节点练习（{{ node?.title ?? nodeId }}）</h3>

    <p v-if="gradeError !== ''" class="error" role="alert" data-testid="practice-error">
      {{ gradeError }}
    </p>

    <div class="section-block" data-testid="inline-practice-section">
      <h4>随堂练习（usage = inline）</h4>
      <div v-if="inlineItems.length === 0 && !hideInlineEmpty" class="placeholder" data-testid="practice-placeholder">
        <p>当前节点暂无客观随堂题，可先用下方开放自检自查或前往课程诊断微测。</p>
        <RouterLink :to="`/c/${encodeURIComponent(courseId)}/quiz`">前往诊断微测</RouterLink>
      </div>
      <ol v-else class="quiz-list">
        <li
          v-for="item in inlineItems"
          :key="item.id"
          class="quiz-card"
          :data-testid="`practice-card-${item.id}`"
          :data-qtype="item.qtype"
        >
          <div class="card-head">
            <span class="stem">{{ item.stem }}</span>
            <span class="tier-badge" :data-trust-tier="item.trustTier">
              {{ trustTierLabel(item.trustTier) }}
            </span>
          </div>

          <div v-if="item.qtype === 'single_choice'" class="options">
            <label v-for="option in item.options ?? []" :key="option.key" class="option">
              <input
                v-model="answers[item.id]"
                type="radio"
                :name="`prac-${item.id}`"
                :value="option.key"
                :disabled="results[item.id] !== undefined"
                :data-testid="`practice-option-${item.id}-${option.key}`"
              />
              <span>{{ option.key }}. {{ option.text }}</span>
            </label>
          </div>

          <div v-else-if="item.qtype === 'true_false'" class="options">
            <label class="option">
              <input
                v-model="answers[item.id]"
                type="radio"
                :name="`prac-${item.id}`"
                value="true"
                :disabled="results[item.id] !== undefined"
                :data-testid="`practice-option-${item.id}-true`"
              />
              <span>正确</span>
            </label>
            <label class="option">
              <input
                v-model="answers[item.id]"
                type="radio"
                :name="`prac-${item.id}`"
                value="false"
                :disabled="results[item.id] !== undefined"
                :data-testid="`practice-option-${item.id}-false`"
              />
              <span>错误</span>
            </label>
          </div>

          <div v-else class="numeric-wrap">
            <label>
              答案：
              <input
                v-model="answers[item.id]"
                type="text"
                inputmode="decimal"
                placeholder="请输入数值"
                :disabled="results[item.id] !== undefined"
                :data-testid="`practice-numeric-${item.id}`"
              />
            </label>
          </div>

          <div class="card-actions">
            <button
              v-if="results[item.id] === undefined"
              type="button"
              class="submit-btn"
              :disabled="!canSubmit(item.id) || busy"
              :data-testid="`practice-submit-${item.id}`"
              @click="submitQuestion(item, 'inline')"
            >
              {{ gradingId === item.id ? '判分中…' : '提交判分' }}
            </button>
          </div>

          <div
            v-if="results[item.id] !== undefined"
            class="grade-result"
            :class="results[item.id]!.correct ? 'correct' : 'wrong'"
            :data-testid="`practice-result-${item.id}`"
            :data-correct="results[item.id]!.correct ? 'true' : 'false'"
          >
            <strong>{{ results[item.id]!.correct ? '回答正确' : '回答错误' }}</strong>
            <p :data-testid="`practice-explanation-${item.id}`">
              {{ results[item.id]!.explanation }}
            </p>
          </div>
        </li>
      </ol>

      <div
        v-if="inlineSummary !== null"
        class="summary-banner"
        role="status"
        data-testid="inline-mastery-summary"
        :data-updated-p="String(inlineSummary.nextP)"
      >
        <span>
          随堂正确率 {{ pctText(inlineSummary.accuracy) }}（{{ inlineSummary.correctCount }}/{{ inlineSummary.totalCount }}），
          掌握度已更新为 {{ displayMastery(inlineSummary.nextP).toFixed(2) }}
          （原 {{ displayMastery(inlineSummary.previousP).toFixed(2) }}，{{ isDone ? '已保留完成状态' : '不改变完成状态' }}）
        </span>
        <button type="button" class="secondary-btn" data-testid="inline-redo" @click="redoInline">
          重做本组
        </button>
      </div>
    </div>

    <div
      v-if="selfcheckItems.length > 0"
      class="section-block"
      data-testid="selfcheck-section"
    >
      <div class="section-head">
        <h4>节点自检（1–2 题，可跳过；未通过将移出已完成并触发重排）</h4>
        <button
          v-if="!selfcheckSettled && !selfcheckSkipped"
          type="button"
          class="secondary-btn"
          data-testid="selfcheck-skip"
          @click="skipSelfcheck"
        >
          跳过自检
        </button>
      </div>

      <p v-if="selfcheckSkipped" class="muted" data-testid="selfcheck-skipped-msg">
        已跳过本节点自检，掌握度与计划不变。
      </p>

      <ol v-else class="quiz-list">
        <li
          v-for="item in selfcheckItems"
          :key="item.id"
          class="quiz-card"
          :data-testid="`practice-card-${item.id}`"
          :data-qtype="item.qtype"
        >
          <div class="card-head">
            <span class="stem">{{ item.stem }}</span>
            <span class="tier-badge" :data-trust-tier="item.trustTier">
              {{ trustTierLabel(item.trustTier) }}
            </span>
          </div>

          <div v-if="item.qtype === 'single_choice'" class="options">
            <label v-for="option in item.options ?? []" :key="option.key" class="option">
              <input
                v-model="answers[item.id]"
                type="radio"
                :name="`sc-${item.id}`"
                :value="option.key"
                :disabled="results[item.id] !== undefined"
                :data-testid="`practice-option-${item.id}-${option.key}`"
              />
              <span>{{ option.key }}. {{ option.text }}</span>
            </label>
          </div>

          <div v-else-if="item.qtype === 'true_false'" class="options">
            <label class="option">
              <input
                v-model="answers[item.id]"
                type="radio"
                :name="`sc-${item.id}`"
                value="true"
                :disabled="results[item.id] !== undefined"
                :data-testid="`practice-option-${item.id}-true`"
              />
              <span>正确</span>
            </label>
            <label class="option">
              <input
                v-model="answers[item.id]"
                type="radio"
                :name="`sc-${item.id}`"
                value="false"
                :disabled="results[item.id] !== undefined"
                :data-testid="`practice-option-${item.id}-false`"
              />
              <span>错误</span>
            </label>
          </div>

          <div v-else class="numeric-wrap">
            <label>
              答案：
              <input
                v-model="answers[item.id]"
                type="text"
                inputmode="decimal"
                placeholder="请输入数值"
                :disabled="results[item.id] !== undefined"
                :data-testid="`practice-numeric-${item.id}`"
              />
            </label>
          </div>

          <div class="card-actions">
            <button
              v-if="results[item.id] === undefined"
              type="button"
              class="submit-btn"
              :disabled="!canSubmit(item.id) || busy"
              :data-testid="`practice-submit-${item.id}`"
              @click="submitQuestion(item, 'selfcheck')"
            >
              {{ gradingId === item.id ? '判分中…' : '提交自检' }}
            </button>
          </div>

          <div
            v-if="results[item.id] !== undefined"
            class="grade-result"
            :class="results[item.id]!.correct ? 'correct' : 'wrong'"
            :data-testid="`practice-result-${item.id}`"
            :data-correct="results[item.id]!.correct ? 'true' : 'false'"
          >
            <strong>{{ results[item.id]!.correct ? '自检正确' : '自检未通过' }}</strong>
            <p :data-testid="`practice-explanation-${item.id}`">
              {{ results[item.id]!.explanation }}
            </p>
          </div>
        </li>
      </ol>

      <p
        v-if="selfcheckSummary !== null"
        class="summary-banner"
        :class="selfcheckSummary.passed ? 'ok' : 'warn'"
        role="status"
        data-testid="selfcheck-summary"
      >
        <template v-if="selfcheckSummary.passed">
          自检通过，掌握度已提升至 {{ displayMastery(selfcheckSummary.nextP).toFixed(2) }}。
        </template>
        <template v-else>
          自检未通过，掌握度调整至 {{ displayMastery(selfcheckSummary.nextP).toFixed(2) }}，已移出已完成并触发重排。
        </template>
      </p>
    </div>

    <div
      v-if="openSelfChecks.length > 0"
      class="section-block"
      data-testid="open-selfcheck-section"
    >
      <h4>开放自检（不判分 · L0 口头自查）</h4>
      <p class="muted">以下开放问题用于费曼式自查，不调用判分接口，也不修改掌握度。</p>
      <ul class="open-list">
        <li v-for="(question, idx) in openSelfChecks" :key="idx">
          <label class="option">
            <input v-model="checkedOpen[idx]" type="checkbox" :data-testid="`open-selfcheck-${idx}`" />
            <span>{{ question }}</span>
          </label>
        </li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.practice-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.practice-panel h3 {
  margin: 0;
  font-size: 15px;
  color: #101828;
}
.section-block {
  border-top: 1px solid #f2f4f7;
  padding-top: 10px;
}
.section-block h4 {
  margin: 0 0 8px;
  font-size: 13px;
  color: #344054;
}
.section-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}
.section-head h4 {
  margin: 0;
}
.placeholder {
  border: 1px dashed #d0d5dd;
  border-radius: 10px;
  padding: 14px;
  background: #f9fafb;
  color: #475467;
  font-size: 13px;
}
.quiz-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.quiz-card {
  border: 1px solid #e4e7ec;
  border-radius: 8px;
  padding: 12px;
  background: #fff;
}
.card-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px;
  margin-bottom: 8px;
}
.stem {
  font-weight: 600;
  font-size: 14px;
}
.tier-badge {
  flex-shrink: 0;
  border-radius: 999px;
  padding: 1px 8px;
  font-size: 11px;
  background: #f2f4f7;
  color: #344054;
}
.options {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.option {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 13px;
  cursor: pointer;
}
.numeric-wrap input {
  width: 140px;
  border: 1px solid #d0d5dd;
  border-radius: 6px;
  padding: 5px 8px;
  font: inherit;
}
.card-actions {
  margin-top: 8px;
}
.submit-btn,
.secondary-btn {
  border: 1px solid #d0d5dd;
  border-radius: 6px;
  padding: 5px 12px;
  font-size: 12px;
  cursor: pointer;
  background: #fff;
  color: #344054;
}
.submit-btn {
  border-color: #2563eb;
  background: #2563eb;
  color: #fff;
}
.submit-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.grade-result {
  margin-top: 8px;
  padding: 8px 10px;
  border-radius: 6px;
  font-size: 13px;
}
.grade-result.correct {
  background: #ecfdf3;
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
.summary-banner {
  margin-top: 10px;
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  border: 1px solid #abefc6;
  background: #ecfdf3;
  color: #067647;
  border-radius: 8px;
  padding: 8px 12px;
  font-size: 13px;
}
.summary-banner.warn {
  border-color: #fedf89;
  background: #fffaeb;
  color: #93370d;
}
.open-list {
  list-style: none;
  margin: 6px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.error {
  margin: 0;
  color: #b42318;
  font-size: 13px;
}
.muted {
  margin: 0;
  color: #667085;
  font-size: 12px;
}
</style>
