<script setup lang="ts">
import type { CourseGraph, Plan, PlanTask, UserStudyState } from '@examgraph/schema';
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import type { StatePatch } from '../api/client.js';
import { getApiClient } from '../api/client.js';
import TaskCard from '../components/TaskCard.vue';
import {
  KIND_LABELS,
  deriveLearningDays,
  diffPlans,
  increaseDailyBudget,
  lowerTargetPatch,
  paramsFromState,
  type LearningSession,
  type MovedTask,
  type PlanDiff,
} from '../lib/plan.js';
import { computeCompleteMastery } from '../lib/practice.js';
import { usePlanStore } from '../stores/plan.js';

interface SelfcheckPrompt {
  nodeId: string;
  title: string;
}

const route = useRoute();
const router = useRouter();
const planStore = usePlanStore();

const courseId = computed(() => String(route.params.id ?? ''));
const routeParamsText = computed(() =>
  JSON.stringify({
    id: route.params.id ?? null,
    jobId: route.params.jobId ?? null,
    nodeId: route.params.nodeId ?? null,
  }),
);

const graph = ref<CourseGraph | null>(null);
const state = ref<UserStudyState | null>(null);
const plan = ref<Plan | null>(null);
const loading = ref(true);
const loadError = ref('');
const actionError = ref('');
const actionBusy = ref(false);
const completingTaskId = ref<string | null>(null);
const changeDiff = ref<PlanDiff | null>(null);
const paramChange = ref('');
const selfcheckPrompt = ref<SelfcheckPrompt | null>(null);

const nodeTitles = computed(() => {
  const map = new Map<string, string>();
  for (const node of graph.value?.nodes ?? []) map.set(node.id, node.title);
  return map;
});

const learningDays = computed(() =>
  plan.value === null ? [] : deriveLearningDays(plan.value.tasks),
);

const lockedNodeIds = computed(() => {
  const current = state.value;
  if (current === null) return new Set<string>();
  const done = new Set(current.done);
  return new Set(Object.keys(current.progress).filter((nodeId) => !done.has(nodeId)));
});

const expectedGap = computed(() => {
  const current = plan.value?.expected;
  if (current === undefined) return 0;
  return current.target - current.after;
});

const gapText = computed(() => {
  const gap = expectedGap.value;
  if (gap <= 0) return '已达目标分';
  return `距离目标还差 ${formatScore(gap)} 分`;
});

const gaps = computed(() => {
  const current = plan.value?.expected;
  if (current === undefined) return { before: 0, after: 0, target: 100 };
  return {
    before: clampPercent(current.before),
    after: clampPercent(current.after),
    target: clampPercent(current.target),
  };
});

function todayIso(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

function formatScore(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function formatMinutes(value: number): string {
  const rounded = Number.isInteger(value) ? String(value) : value.toFixed(1);
  return `${rounded} 分钟`;
}

function movedLabel(item: MovedTask): string {
  if (item.next.day < item.previous.day) return '提前';
  if (item.next.day > item.previous.day) return '顺延';
  return '调整';
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function nodeTitle(nodeId: string): string {
  return nodeTitles.value.get(nodeId) ?? nodeId;
}

function taskIndex(taskId: string): number {
  const index = plan.value?.tasks.findIndex((task) => task.id === taskId) ?? -1;
  return index < 0 ? 0 : index + 1;
}

function isLocked(nodeId: string): boolean {
  return lockedNodeIds.value.has(nodeId);
}

function sessionMinutes(session: LearningSession): string {
  return formatScore(session.tasks.reduce((sum, task) => sum + task.minutes, 0));
}

function dayDate(day: number): string | null {
  const budgets = state.value?.dailyBudget ?? [];
  return budgets[day - 1]?.date ?? null;
}

function updatePlanState(
  nextState: UserStudyState,
  nextPlan: Plan,
  options: { diff: boolean; message?: string },
): void {
  const previousTasks = plan.value?.tasks ?? [];
  state.value = nextState;
  plan.value = nextPlan;
  planStore.setPlan(nextPlan);
  if (options.diff) changeDiff.value = diffPlans(previousTasks, nextPlan.tasks);
  paramChange.value = options.message ?? '';
}

async function loadPlan(): Promise<void> {
  loading.value = true;
  loadError.value = '';
  try {
    const client = getApiClient();
    const [loadedState, loadedGraph] = await Promise.all([
      client.getState(courseId.value),
      client.getGraph(courseId.value),
    ]);
    graph.value = loadedGraph;
    state.value = loadedState;
    const loadedPlan = await client.createPlan(courseId.value, {
      state: loadedState,
      params: paramsFromState(loadedState),
    });
    plan.value = loadedPlan;
    planStore.setPlan(loadedPlan);
    const pendingDiff = planStore.consumeLastDiff(courseId.value);
    if (pendingDiff !== null) changeDiff.value = pendingDiff;
  } catch (error) {
    loadError.value = errorMessage(error);
  } finally {
    loading.value = false;
  }
}

async function markComplete(task: PlanTask): Promise<void> {
  if (completingTaskId.value !== null || actionBusy.value || state.value === null) return;
  completingTaskId.value = task.id;
  actionError.value = '';
  try {
    const client = getApiClient();
    const params = paramsFromState(state.value);
    const outcome = computeCompleteMastery(
      state.value,
      task.nodeId,
      params,
      new Date().toISOString(),
    );
    const nextNodeState = outcome.updatedState.nodeStates[task.nodeId]!;
    const updatedState = await client.saveState(courseId.value, {
      done: outcome.updatedState.done,
      nodeStates: { [task.nodeId]: nextNodeState },
    });
    const nextPlan = await client.createPlan(courseId.value, {
      state: updatedState,
      params: paramsFromState(updatedState),
    });
    updatePlanState(updatedState, nextPlan, { diff: true });
    selfcheckPrompt.value = { nodeId: task.nodeId, title: nodeTitle(task.nodeId) };
  } catch (error) {
    actionError.value = errorMessage(error);
  } finally {
    completingTaskId.value = null;
  }
}

async function applyStatePatch(patch: StatePatch, message: string): Promise<boolean> {
  if (actionBusy.value || completingTaskId.value !== null) return false;
  actionBusy.value = true;
  actionError.value = '';
  try {
    const client = getApiClient();
    const updatedState = await client.saveState(courseId.value, patch);
    const nextPlan = await client.createPlan(courseId.value, {
      state: updatedState,
      params: paramsFromState(updatedState),
    });
    updatePlanState(updatedState, nextPlan, { diff: true, message });
    selfcheckPrompt.value = null;
    return true;
  } catch (error) {
    actionError.value = errorMessage(error);
    return false;
  } finally {
    actionBusy.value = false;
  }
}

async function increaseBudget(): Promise<void> {
  const current = state.value;
  if (current === null) return;
  const before = current.dailyBudget;
  const next = increaseDailyBudget(before, todayIso());
  const message =
    before.length === 0
      ? `每日预算 未设置 → 今天 ${next[0]?.minutes ?? 0} 分钟`
      : `每日预算 ${before.map((entry) => entry.minutes).join('/')} → ${next
          .map((entry) => entry.minutes)
          .join('/')} 分钟`;
  await applyStatePatch({ dailyBudget: next }, message);
}

async function lowerTarget(): Promise<void> {
  const current = state.value;
  if (current === null) return;
  const patch = lowerTargetPatch(current);
  if (patch === null) return;
  const previousParams = paramsFromState(current);
  const message = `目标分 ${current.target} → ${patch.target}（p′ ${previousParams.pPost} → ${patch.params.pPost}，margin ${previousParams.margin} → ${patch.params.margin}）`;
  await applyStatePatch(
    { target: patch.target, params: patch.params },
    message,
  );
}

function startSelfcheck(): void {
  const prompt = selfcheckPrompt.value;
  if (prompt === null) return;
  selfcheckPrompt.value = null;
  void router.push({
    name: 'learn',
    params: { id: courseId.value, nodeId: prompt.nodeId },
    query: { selfcheck: '1' },
  });
}

function skipSelfcheck(): void {
  selfcheckPrompt.value = null;
}

onMounted(() => {
  void loadPlan();
});
</script>

<template>
  <section class="plan" data-testid="route-view" data-route="plan">
    <pre hidden data-testid="route-params">{{ routeParamsText }}</pre>

    <header class="plan-header">
      <div>
        <h1>今日任务</h1>
        <p class="lead">按天安排任务流，卡片直接进入学习页；完成后可立即重算计划。</p>
      </div>
    </header>

    <p v-if="loading" data-testid="plan-loading">正在计算今日计划…</p>
    <p v-if="loadError !== ''" class="error" role="alert" data-testid="load-error">
      {{ loadError }}
    </p>
    <p v-if="actionError !== ''" class="error" role="alert" data-testid="plan-error">
      {{ actionError }}
    </p>

    <template v-if="!loading && loadError === '' && plan !== null">
      <section class="status-bar" data-testid="expected-bar">
        <div class="score-row">
          <span>
            当前期望分
            <strong data-testid="expected-before">{{ formatScore(plan.expected.before) }}</strong>
          </span>
          <span class="arrow">→</span>
          <span>
            完成计划后预计分
            <strong data-testid="expected-after">{{ formatScore(plan.expected.after) }}</strong>
          </span>
          <span class="slash">/</span>
          <span>
            目标分
            <strong data-testid="expected-target">{{ formatScore(plan.expected.target) }}</strong>
          </span>
          <span class="gap-text" data-testid="expected-gap">{{ gapText }}</span>
        </div>

        <div
          class="gap-track"
          role="img"
          aria-label="预计分差距条"
          data-testid="expected-progress"
          :data-before="plan.expected.before"
          :data-after="plan.expected.after"
          :data-target="plan.expected.target"
        >
          <div class="gap-fill" :style="{ width: `${gaps.after}%` }" />
          <span class="gap-marker before" :style="{ left: `${gaps.before}%` }" title="当前期望分" />
          <span class="gap-marker target" :style="{ left: `${gaps.target}%` }" title="目标分" />
        </div>
        <div class="gap-legend">
          <span>当前 {{ formatScore(plan.expected.before) }}</span>
          <span>预计 {{ formatScore(plan.expected.after) }}</span>
          <span>目标 {{ formatScore(plan.expected.target) }}</span>
        </div>

        <p v-if="paramChange !== ''" class="param-change" data-testid="param-change">
          {{ paramChange }}
        </p>

        <div
          v-if="!plan.expected.feasible"
          class="infeasible-alert"
          role="alert"
          data-testid="infeasible-alert"
        >
          <div>
            <strong>当前计划无法达到目标分</strong>
            <span>
              预计 {{ formatScore(plan.expected.after) }} / 目标
              {{ formatScore(plan.expected.target) }}，可以快速调整参数后重算。
            </span>
          </div>
          <div class="quick-actions">
            <button
              type="button"
              class="quick-button"
              data-testid="increase-budget"
              :disabled="actionBusy"
              @click="increaseBudget"
            >
              增加每日时长
            </button>
            <button
              type="button"
              class="quick-button"
              data-testid="lower-target"
              :disabled="actionBusy || state?.target === 60"
              @click="lowerTarget"
            >
              降低目标分
            </button>
          </div>
        </div>
      </section>

      <section v-if="changeDiff !== null" class="change-banner" data-testid="change-banner">
        <strong>
          计划已更新：新增 {{ changeDiff.counts.added }} 项、顺延
          {{ changeDiff.counts.moved }} 项、移出 {{ changeDiff.counts.removed }} 项
        </strong>
        <ul class="change-details" data-testid="change-details">
          <li
            v-for="task in changeDiff.added"
            :key="`added-${task.id}`"
            data-change-type="added"
            :data-task-id="task.id"
          >
            新增：{{ task.id }}（{{ nodeTitle(task.nodeId) }}）· 第 {{ task.day }} 天 ·
            {{ formatMinutes(task.minutes) }} · +{{ formatScore(task.gain) }} 分
          </li>
          <li
            v-for="item in changeDiff.moved"
            :key="`moved-${item.next.id}`"
            data-change-type="moved"
            :data-task-id="item.next.id"
          >
            {{ movedLabel(item) }}：{{ item.next.id }}（{{ nodeTitle(item.next.nodeId) }}）· 第
            {{ item.previous.day }} 天 {{ formatMinutes(item.previous.minutes) }} → 第
            {{ item.next.day }} 天 {{ formatMinutes(item.next.minutes) }}
          </li>
          <li
            v-for="task in changeDiff.removed"
            :key="`removed-${task.id}`"
            data-change-type="removed"
            :data-task-id="task.id"
          >
            移出：{{ task.id }}（{{ nodeTitle(task.nodeId) }}）· 第 {{ task.day }} 天 ·
            {{ formatMinutes(task.minutes) }}
          </li>
        </ul>
      </section>

      <ul v-if="plan.warnings.length > 0" class="warnings" data-testid="plan-warnings">
        <li v-for="(warning, index) in plan.warnings" :key="index" data-testid="plan-warning">
          {{ warning }}
        </li>
      </ul>

      <p v-if="plan.tasks.length === 0" class="empty" data-testid="plan-empty">
        暂无待学习任务。请先在考前设置中填写每日预算或完成诊断微测。
      </p>

      <section
        v-for="day in learningDays"
        :key="day.day"
        class="plan-day"
        data-testid="plan-day"
        :data-day="day.day"
      >
        <header class="day-header">
          <h2>
            {{ day.day === 1 ? '今天' : `第 ${day.day} 天` }}
            <span v-if="dayDate(day.day) !== null" class="day-date">{{ dayDate(day.day) }}</span>
          </h2>
          <span class="day-total">当日合计 {{ formatMinutes(day.totalMinutes) }}</span>
        </header>

        <div
          v-for="session in day.sessions"
          :key="session.id"
          class="learning-session"
          data-testid="learning-session"
          :data-merged="session.merged ? 'true' : 'false'"
          :data-session-kind="session.kind"
        >
          <p v-if="session.merged" class="session-note" data-testid="session-note">
            学习会话：连续 {{ session.tasks.length }} 项{{ KIND_LABELS[session.kind] }} ·
            {{ sessionMinutes(session) }} 分钟
          </p>
          <div class="session-cards">
            <TaskCard
              v-for="task in session.tasks"
              :key="task.id"
              :task="task"
              :index="taskIndex(task.id)"
              :title="nodeTitle(task.nodeId)"
              :course-id="courseId"
              :locked="isLocked(task.nodeId)"
              :busy="completingTaskId === task.id"
              @complete="markComplete"
            />
          </div>
        </div>
      </section>
    </template>

    <aside
      v-if="selfcheckPrompt !== null"
      class="selfcheck-toast"
      role="status"
      data-testid="selfcheck-prompt"
    >
      <p>
        想花 1 分钟做 2 道题确认真会了吗？
        <span class="selfcheck-node">{{ selfcheckPrompt.title }}</span>
      </p>
      <div class="toast-actions">
        <button type="button" class="primary" data-testid="start-selfcheck" @click="startSelfcheck">
          开始自检
        </button>
        <button type="button" data-testid="skip-selfcheck" @click="skipSelfcheck">先跳过</button>
      </div>
    </aside>
  </section>
</template>

<style scoped>
.plan {
  max-width: 56rem;
  font-family:
    system-ui,
    -apple-system,
    'PingFang SC',
    'Microsoft YaHei',
    sans-serif;
}
.plan-header {
  margin-bottom: 12px;
}
.plan-header h1 {
  margin: 0 0 4px;
}
.lead {
  margin: 0;
  color: #475467;
  font-size: 14px;
}
.status-bar {
  border: 1px solid #e4e7ec;
  border-radius: 12px;
  padding: 14px 16px;
  background: #fff;
  margin-bottom: 14px;
}
.score-row {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px;
  font-size: 14px;
  color: #344054;
}
.score-row strong {
  font-size: 18px;
  color: #101828;
}
.arrow,
.slash {
  color: #98a2b3;
}
.gap-text {
  margin-left: auto;
  font-weight: 600;
  color: #b54708;
}
.gap-track {
  position: relative;
  height: 10px;
  border-radius: 999px;
  background: #f2f4f7;
  margin: 12px 0 6px;
}
.gap-fill {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #84caff, #2f6fed);
}
.gap-marker {
  position: absolute;
  top: -3px;
  width: 2px;
  height: 16px;
  background: #344054;
}
.gap-marker.target {
  background: #d92d20;
}
.gap-legend {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  color: #667085;
  font-size: 12px;
}
.param-change {
  margin: 8px 0 0;
  padding: 6px 10px;
  border-radius: 8px;
  background: #ecfdf3;
  color: #067647;
  font-size: 13px;
}
.infeasible-alert {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid #fecdca;
  background: #fef3f2;
  color: #912018;
  font-size: 13px;
}
.infeasible-alert span {
  display: block;
  margin-top: 2px;
  color: #b42318;
}
.quick-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.quick-button {
  font: inherit;
  font-size: 13px;
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px solid #f04438;
  background: #fff;
  color: #b42318;
  cursor: pointer;
}
.quick-button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.change-banner {
  border: 1px solid #b2ddff;
  background: #eff8ff;
  border-radius: 12px;
  padding: 12px 14px;
  margin-bottom: 14px;
  font-size: 13px;
  color: #175cd3;
}
.change-details {
  margin: 8px 0 0;
  padding-left: 18px;
  color: #344054;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.warnings {
  margin: 0 0 12px;
  padding: 10px 14px 10px 30px;
  border-radius: 10px;
  background: #fffaeb;
  color: #93370d;
  font-size: 13px;
}
.plan-day {
  margin-bottom: 20px;
}
.day-header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 8px;
}
.day-header h2 {
  margin: 0;
  font-size: 18px;
}
.day-date {
  margin-left: 8px;
  color: #667085;
  font-size: 13px;
  font-weight: 400;
}
.day-total {
  color: #475467;
  font-size: 13px;
}
.learning-session {
  margin-bottom: 10px;
}
.session-note {
  margin: 0 0 6px;
  color: #475467;
  font-size: 12px;
}
.session-cards {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.empty {
  color: #667085;
}
.error {
  color: #d92d20;
  font-size: 13px;
  margin: 8px 0 0;
}
.selfcheck-toast {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 20;
  max-width: 24rem;
  padding: 14px 16px;
  border-radius: 12px;
  background: #101828;
  color: #fff;
  box-shadow: 0 8px 24px rgb(16 24 40 / 24%);
  font-size: 14px;
}
.selfcheck-toast p {
  margin: 0 0 10px;
}
.selfcheck-node {
  display: block;
  margin-top: 4px;
  color: #d1d5db;
  font-size: 12px;
}
.toast-actions {
  display: flex;
  gap: 8px;
}
.toast-actions button {
  font: inherit;
  font-size: 13px;
  padding: 6px 12px;
  border-radius: 8px;
  border: 1px solid #475467;
  background: transparent;
  color: #fff;
  cursor: pointer;
}
.toast-actions button.primary {
  background: #2f6fed;
  border-color: #2f6fed;
}
</style>
