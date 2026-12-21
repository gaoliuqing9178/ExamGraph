<script setup lang="ts">
import type { CourseGraph, Plan, UserStudyState } from '@examgraph/schema';
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';

import { getApiClient } from '../api/client.js';
import { paramsFromState } from '../lib/plan.js';
import {
  TIER_TABS,
  buildTierLists,
  summarizeInclusion,
  type InclusionSummary,
  type TierItem,
  type TierKey,
} from '../lib/tiers.js';
import { usePlanStore } from '../stores/plan.js';

interface PendingInclude {
  item: TierItem;
  beforePlan: Plan;
  previewPlan: Plan;
  summary: InclusionSummary;
}

interface InclusionResult {
  nodeId: string;
  title: string;
  preview: InclusionSummary;
  actual: InclusionSummary;
}

const route = useRoute();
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
const activeTab = ref<TierKey>('main');
const pending = ref<PendingInclude | null>(null);
const result = ref<InclusionResult | null>(null);

const lists = computed(() => buildTierLists(graph.value, plan.value ?? emptyPlanForView()));

const tierCounts = computed<Record<TierKey, number>>(() => ({
  main: plan.value?.tasks.length ?? 0,
  sprint: plan.value?.sprint.length ?? 0,
  defer: plan.value?.defer.length ?? 0,
}));

const currentItems = computed<TierItem[]>(() => lists.value[activeTab.value]);

function emptyPlanForView(): Plan {
  return {
    tasks: [],
    sprint: [],
    defer: [],
    expected: { before: 0, after: 0, target: 80, threshold: 80, feasible: false },
    warnings: [],
    design: {
      judgments: [],
      diagramQueue: [],
      audioQueue: [],
      summary: { totalNodes: 0, diagramRequired: 0, listenFirst: 0 },
    },
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function formatScore(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function signed(value: number): string {
  const text = formatScore(value);
  return value > 0 ? `+${text}` : text;
}

function titleFor(nodeId: string): string {
  return graph.value?.nodes.find((node) => node.id === nodeId)?.title ?? nodeId;
}

function displacedText(summary: InclusionSummary): string {
  if (summary.displaced.length === 0) return '无';
  return summary.displaced
    .map((item) => `${titleFor(item.nodeId)}（-${formatScore(item.gain)} 分）`)
    .join('、');
}

async function load(): Promise<void> {
  loading.value = true;
  loadError.value = '';
  try {
    const client = getApiClient();
    const [loadedState, loadedGraph] = await Promise.all([
      client.getState(courseId.value),
      client.getGraph(courseId.value),
    ]);
    state.value = loadedState;
    graph.value = loadedGraph;
    const loadedPlan = await client.createPlan(courseId.value, {
      state: loadedState,
      params: paramsFromState(loadedState),
    });
    plan.value = loadedPlan;
    planStore.setPlan(loadedPlan);
  } catch (error) {
    loadError.value = errorMessage(error);
  } finally {
    loading.value = false;
  }
}

function selectTab(key: TierKey): void {
  activeTab.value = key;
  actionError.value = '';
}

async function openPreview(item: TierItem): Promise<void> {
  if (actionBusy.value || state.value === null || plan.value === null) return;
  actionBusy.value = true;
  actionError.value = '';
  try {
    const client = getApiClient();
    const currentState = state.value;
    const beforePlan = plan.value;
    const previewPlan = await client.dryRunPlan(courseId.value, {
      edit: { forcedInclude: [item.nodeId] },
      state: currentState,
      params: paramsFromState(currentState),
    });
    pending.value = {
      item,
      beforePlan,
      previewPlan,
      summary: summarizeInclusion(beforePlan, previewPlan, item.nodeId),
    };
  } catch (error) {
    actionError.value = errorMessage(error);
  } finally {
    actionBusy.value = false;
  }
}

function cancelInclude(): void {
  pending.value = null;
  actionError.value = '';
}

async function confirmInclude(): Promise<void> {
  const active = pending.value;
  if (active === null || actionBusy.value) return;
  actionBusy.value = true;
  actionError.value = '';
  try {
    const client = getApiClient();
    const updatedState = await client.saveState(courseId.value, {
      edits: { forcedInclude: [active.item.nodeId] },
    });
    const actualPlan = await client.createPlan(courseId.value, {
      state: updatedState,
      params: paramsFromState(updatedState),
    });
    const actual = summarizeInclusion(active.beforePlan, actualPlan, active.item.nodeId);
    state.value = updatedState;
    plan.value = actualPlan;
    planStore.setPlan(actualPlan);
    result.value = {
      nodeId: active.item.nodeId,
      title: active.item.title,
      preview: active.summary,
      actual,
    };
    pending.value = null;
    activeTab.value = 'main';
  } catch (error) {
    actionError.value = errorMessage(error);
  } finally {
    actionBusy.value = false;
  }
}

onMounted(() => {
  void load();
});
</script>

<template>
  <section class="tier-list" data-testid="route-view" data-route="list">
    <pre hidden data-testid="route-params">{{ routeParamsText }}</pre>

    <header class="tier-header">
      <div>
        <h1>三档清单</h1>
        <p class="lead">按主线、最后冲刺与建议暂缓安排学习顺序；纳入前先预览耗时与分差。</p>
      </div>
    </header>

    <p v-if="loading" data-testid="tier-loading">正在加载三档清单…</p>
    <p v-if="loadError !== ''" class="error" role="alert" data-testid="tier-load-error">
      {{ loadError }}
    </p>
    <p v-if="actionError !== ''" class="error" role="alert" data-testid="tier-error">
      {{ actionError }}
    </p>

    <template v-if="!loading && loadError === '' && plan !== null">
      <nav class="tier-tabs" role="tablist" aria-label="三档清单">
        <button
          v-for="tab in TIER_TABS"
          :key="tab.key"
          type="button"
          role="tab"
          class="tier-tab"
          :class="{ active: activeTab === tab.key }"
          :aria-selected="activeTab === tab.key"
          data-testid="tier-tab"
          :data-tier="tab.key"
          @click="selectTab(tab.key)"
        >
          {{ tab.label }}
          <span class="tab-count">{{ tierCounts[tab.key] }}</span>
        </button>
      </nav>

      <section
        v-if="result !== null"
        class="include-result"
        data-testid="include-result"
        role="status"
      >
        <strong>已纳入《{{ result.title }}》</strong>
        <p>
          耗时增量
          <span data-testid="result-minutes">{{ signed(result.actual.extraMinutes) }} 分钟</span>
          · 预计分差
          <span data-testid="result-gap">{{ formatScore(result.actual.gapAfter) }} 分</span>
          · 预计分变化
          <span data-testid="result-score-delta">{{ signed(result.actual.scoreDelta) }} 分</span>
        </p>
        <p>
          被挤出任务：
          <span data-testid="result-displaced">{{ displacedText(result.actual) }}</span>
        </p>
      </section>

      <p v-if="currentItems.length === 0" class="empty" data-testid="tier-empty">
        当前档位暂无条目。
      </p>

      <div v-else class="tier-items" role="tabpanel">
        <article
          v-for="item in currentItems"
          :key="item.key"
          class="tier-item"
          data-testid="tier-item"
          :data-node-id="item.nodeId"
          :data-tier="activeTab"
          :data-reason="item.reason ?? undefined"
        >
          <header class="item-head">
            <div class="item-title-row">
              <h2 data-testid="tier-title">{{ item.title }}</h2>
              <span v-if="item.floor" class="badge floor-badge" data-testid="floor-badge">保底</span>
              <span
                v-if="item.reasonLabel !== null"
                class="badge reason-badge"
                data-testid="tier-reason"
              >
                暂缓原因：{{ item.reasonLabel }}
              </span>
              <span v-if="item.kind !== null" class="badge kind-badge">
                {{ item.kind === 'prereq' ? '前置补课' : item.kind === 'core' ? '概念学习' : '真题演练' }}
              </span>
            </div>
            <span class="item-minutes">
              <template v-if="item.minutes !== null">{{ formatScore(item.minutes) }} 分钟</template>
              <template v-if="item.gain !== null"> · 预计 +{{ formatScore(item.gain) }} 分</template>
            </span>
          </header>

          <p v-if="item.summary !== ''" class="item-summary">{{ item.summary }}</p>
          <dl class="item-meta">
            <div>
              <dt>依据：</dt>
              <dd data-testid="tier-basis">{{ item.basis }}</dd>
            </div>
            <div>
              <dt>置信度：</dt>
              <dd data-testid="tier-confidence">{{ item.confidenceText }}</dd>
            </div>
            <div>
              <dt>风险：</dt>
              <dd data-testid="tier-risk">{{ item.risk }}</dd>
            </div>
          </dl>

          <div v-if="activeTab !== 'main'" class="item-actions">
            <button
              type="button"
              class="primary"
              data-testid="include-item"
              :disabled="actionBusy"
              @click="openPreview(item)"
            >
              一键纳入
            </button>
          </div>
        </article>
      </div>
    </template>

    <div
      v-if="pending !== null"
      class="modal-backdrop"
      data-testid="include-modal"
      role="dialog"
      aria-modal="true"
      aria-label="纳入预览"
    >
      <section class="modal">
        <h2>纳入预览</h2>
        <p class="modal-lead">
          纳入《{{ pending.item.title }}》需额外
          <strong data-testid="preview-minutes">{{ signed(pending.summary.extraMinutes) }} 分钟</strong>
          （新增任务合计 {{ formatScore(pending.summary.addedMinutes) }} 分钟，总耗时
          {{ formatScore(pending.summary.totalBefore) }} →
          {{ formatScore(pending.summary.totalAfter) }} 分钟）。
        </p>
        <p>
          将挤出任务：
          <span data-testid="preview-displaced">{{ displacedText(pending.summary) }}</span>
        </p>
        <p>
          预计分差
          <span data-testid="preview-gap">{{ formatScore(pending.summary.gapAfter) }} 分</span>
          （纳入前 {{ formatScore(pending.summary.gapBefore) }} 分），预计分变化
          <span data-testid="preview-score-delta">{{ signed(pending.summary.scoreDelta) }} 分</span>。
        </p>
        <div class="modal-actions">
          <button
            type="button"
            class="primary"
            data-testid="confirm-include"
            :disabled="actionBusy"
            @click="confirmInclude"
          >
            确认纳入
          </button>
          <button
            type="button"
            data-testid="cancel-include"
            :disabled="actionBusy"
            @click="cancelInclude"
          >
            取消
          </button>
        </div>
      </section>
    </div>
  </section>
</template>

<style scoped>
.tier-list {
  max-width: 56rem;
  font-family:
    system-ui,
    -apple-system,
    'PingFang SC',
    'Microsoft YaHei',
    sans-serif;
}
.tier-header {
  margin-bottom: 12px;
}
.tier-header h1 {
  margin: 0 0 4px;
}
.lead {
  margin: 0;
  color: #475467;
  font-size: 14px;
}
.error {
  color: #b42318;
  background: #fef3f2;
  border: 1px solid #fecdca;
  border-radius: 8px;
  padding: 8px 12px;
}
.tier-tabs {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin: 14px 0;
}
.tier-tab {
  border: 1px solid #d0d5dd;
  background: #fff;
  color: #344054;
  border-radius: 999px;
  padding: 8px 14px;
  cursor: pointer;
  font-size: 14px;
}
.tier-tab.active {
  border-color: #2563eb;
  background: #eff6ff;
  color: #1d4ed8;
  font-weight: 600;
}
.tab-count {
  margin-left: 6px;
  font-size: 12px;
  color: #667085;
}
.tier-items {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.tier-item {
  border: 1px solid #e4e7ec;
  border-radius: 12px;
  padding: 14px 16px;
  background: #fff;
}
.item-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px;
  align-items: baseline;
}
.item-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.item-title-row h2 {
  margin: 0;
  font-size: 16px;
}
.item-minutes {
  color: #475467;
  font-size: 13px;
}
.badge {
  border-radius: 999px;
  padding: 2px 8px;
  font-size: 12px;
  border: 1px solid #d0d5dd;
  color: #344054;
  background: #f9fafb;
}
.floor-badge {
  border-color: #fedf89;
  background: #fffaeb;
  color: #b54708;
}
.reason-badge {
  border-color: #fecdca;
  background: #fef3f2;
  color: #b42318;
}
.item-summary {
  margin: 8px 0 0;
  color: #475467;
  font-size: 13px;
}
.item-meta {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
  gap: 8px 16px;
  margin: 10px 0 0;
}
.item-meta dt {
  font-size: 12px;
  color: #667085;
}
.item-meta dd {
  margin: 2px 0 0;
  font-size: 13px;
  color: #101828;
}
.item-actions {
  margin-top: 10px;
}
button.primary {
  border: 1px solid #2563eb;
  background: #2563eb;
  color: #fff;
  border-radius: 8px;
  padding: 7px 14px;
  cursor: pointer;
}
button:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.include-result {
  border: 1px solid #abefc6;
  background: #ecfdf3;
  color: #067647;
  border-radius: 10px;
  padding: 10px 14px;
  margin-bottom: 12px;
}
.include-result p {
  margin: 6px 0 0;
  font-size: 13px;
  color: #101828;
}
.empty {
  color: #667085;
}
.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(16, 24, 40, 0.45);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  z-index: 50;
}
.modal {
  width: min(36rem, 100%);
  background: #fff;
  border-radius: 12px;
  padding: 18px 20px;
  box-shadow: 0 12px 32px rgba(16, 24, 40, 0.2);
}
.modal h2 {
  margin: 0 0 8px;
  font-size: 18px;
}
.modal p {
  margin: 8px 0;
  font-size: 14px;
  color: #344054;
}
.modal-actions {
  display: flex;
  gap: 8px;
  margin-top: 14px;
}
</style>
