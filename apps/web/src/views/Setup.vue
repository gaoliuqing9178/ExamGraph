<script setup lang="ts">
import type { UserStudyState } from '@examgraph/schema';
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';

import type { StatePatch } from '../api/client.js';
import { getApiClient } from '../api/client.js';
import { useUiStore } from '../stores/ui.js';

type TargetScore = 60 | 80 | 90;

interface TargetPreset {
  pPost: string;
  margin: string;
  hint: string;
}

/** §4.1 / §4.11：三档目标分对应的 p′ 与 margin（AC2）。 */
const TARGET_PRESETS: Record<TargetScore, TargetPreset> = {
  60: { pPost: '0.70', margin: '5', hint: 'p′ 0.70 且达线容错 +5 分，适合保底冲刺' },
  80: { pPost: '0.85', margin: '0', hint: 'p′ 0.85，标准目标' },
  90: { pPost: '0.92', margin: '0', hint: 'p′ 0.92，高分目标' },
};

const TARGETS: TargetScore[] = [60, 80, 90];

interface BudgetRow {
  date: string;
  minutes: string | number;
}

interface BudgetValidation {
  rows: { date: string; minutes: number }[];
  error: string | null;
}

const route = useRoute();
const ui = useUiStore();

const courseId = computed(() => String(route.params.id ?? ''));
const target = ref<TargetScore>(80);
const examDate = ref('');
const scopeText = ref('');
const budgetRows = ref<BudgetRow[]>([{ date: todayIso(), minutes: '' }]);
const loading = ref(true);
const saving = ref(false);
const loadError = ref('');
const saveError = ref('');
const savedMessage = ref('');

const routeParamsText = computed(() =>
  JSON.stringify({
    id: route.params.id ?? null,
    jobId: route.params.jobId ?? null,
    nodeId: route.params.nodeId ?? null,
  }),
);

function todayIso(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

const preset = computed(() => TARGET_PRESETS[target.value]);

const examDateError = computed(() => {
  const value = examDate.value.trim();
  if (value === '') return null;
  return /^\d{4}-\d{2}-\d{2}$/u.test(value) ? null : '考试日期格式应为 YYYY-MM-DD';
});

function validateBudgetRows(rows: readonly BudgetRow[]): BudgetValidation {
  const parsed: { date: string; minutes: number }[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const date = row.date.trim();
    const raw = String(row.minutes).trim();
    if (raw === '') continue; // 空白行视为未填写
    if (date === '') return { rows: [], error: '请为每日预算选择日期' };
    const minutes = Number(raw);
    if (!Number.isInteger(minutes)) {
      return { rows: [], error: '每日分钟数必须为整数' };
    }
    if (minutes < 30) {
      return { rows: [], error: '每日预算不得少于 30 分钟（FR-07）' };
    }
    if (seen.has(date)) {
      return { rows: [], error: `日期 ${date} 重复，请合并后再保存` };
    }
    seen.add(date);
    parsed.push({ date, minutes });
  }
  parsed.sort((a, b) => a.date.localeCompare(b.date));
  return { rows: parsed, error: null };
}

const budgetValidation = computed(() => validateBudgetRows(budgetRows.value));

const saveDisabled = computed(
  () =>
    loading.value ||
    saving.value ||
    courseId.value === '' ||
    budgetValidation.value.error !== null ||
    examDateError.value !== null,
);

function fillFromState(state: UserStudyState): void {
  target.value = state.target;
  examDate.value = state.examDate ?? '';
  scopeText.value = state.scopeText ?? '';
  budgetRows.value =
    state.dailyBudget.length === 0
      ? [{ date: todayIso(), minutes: '' }]
      : state.dailyBudget.map((entry) => ({ date: entry.date, minutes: String(entry.minutes) }));
}

function addBudgetRow(): void {
  budgetRows.value = [...budgetRows.value, { date: '', minutes: '' }];
}

async function loadState(): Promise<void> {
  loading.value = true;
  loadError.value = '';
  try {
    const state = await getApiClient().getState(courseId.value);
    fillFromState(state);
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : String(error);
  } finally {
    loading.value = false;
  }
}

async function save(): Promise<void> {
  if (saveDisabled.value) return;
  saving.value = true;
  saveError.value = '';
  savedMessage.value = '';
  const exam = examDate.value.trim();
  const scope = scopeText.value.trim();
  const patch: StatePatch = {
    target: target.value,
    dailyBudget: budgetValidation.value.rows,
    examDate: exam === '' ? null : exam,
    scopeText: scope === '' ? null : scopeText.value,
  };
  try {
    const state = await getApiClient().saveState(courseId.value, patch);
    fillFromState(state);
    savedMessage.value = '设置已保存';
    ui.pushToast('设置已保存', 'success');
  } catch (error) {
    saveError.value = error instanceof Error ? error.message : String(error);
  } finally {
    saving.value = false;
  }
}

onMounted(() => {
  void loadState();
});
</script>

<template>
  <section class="setup" data-testid="route-view" data-route="setup">
    <h1>考前设置</h1>
    <pre hidden data-testid="route-params">{{ routeParamsText }}</pre>

    <p v-if="loading" data-testid="setup-loading">正在读取设置…</p>
    <p v-if="loadError !== ''" class="error" role="alert" data-testid="load-error">
      {{ loadError }}
    </p>

    <form class="setup-form" novalidate @submit.prevent="save">
      <fieldset class="group">
        <legend>目标分</legend>
        <div class="target-options">
          <label v-for="option in TARGETS" :key="option" class="target-option">
            <input
              v-model.number="target"
              type="radio"
              name="target"
              :value="option"
              :data-testid="`target-${option}`"
            />
            <span>{{ option }} 分</span>
          </label>
        </div>
        <div
          class="target-explain"
          data-testid="target-explanation"
          :data-target="target"
          :data-p-post="preset.pPost"
          :data-margin="preset.margin"
        >
          <p>
            当前目标分 {{ target }}：p′ =
            <strong data-testid="p-post">{{ preset.pPost }}</strong>，margin =
            <strong data-testid="margin">{{ preset.margin }}</strong>
            <span class="target-pair" data-testid="target-pair">
              ({{ preset.pPost }},{{ preset.margin }})
            </span>
          </p>
          <p class="hint">{{ preset.hint }}</p>
        </div>
      </fieldset>

      <label class="field">
        <span>考试日期（可选）</span>
        <input v-model="examDate" type="date" data-testid="exam-date" />
        <span v-if="examDateError !== null" class="error" role="alert" data-testid="exam-date-error">
          {{ examDateError }}
        </span>
      </label>

      <fieldset class="group">
        <legend>每日预算（分钟）</legend>
        <div class="budget-list">
          <div
            v-for="(row, index) in budgetRows"
            :key="index"
            class="budget-row"
            data-testid="budget-row"
          >
            <input v-model="row.date" type="date" aria-label="日期" data-testid="budget-date" />
            <input
              v-model="row.minutes"
              type="number"
              min="30"
              step="1"
              inputmode="numeric"
              placeholder="至少 30 分钟"
              aria-label="每日分钟数"
              data-testid="budget-minutes"
            />
            <span class="unit">分钟</span>
          </div>
          <button type="button" class="add-row" data-testid="add-budget-row" @click="addBudgetRow">
            添加一天
          </button>
        </div>
        <p
          v-if="budgetValidation.error !== null"
          class="error"
          role="alert"
          data-testid="budget-error"
        >
          {{ budgetValidation.error }}
        </p>
        <p class="hint">每天至少 30 分钟；空白行不会保存。保存时按日期合并到学习状态。</p>
      </fieldset>

      <label class="field">
        <span>考试范围（可选）</span>
        <textarea
          v-model="scopeText"
          rows="4"
          placeholder="示例：第 1–4 章全部；重点：CIDR 子网划分、TCP 拥塞控制；不考：第 7 章"
          data-testid="scope-text"
        />
        <span class="hint">直接粘贴老师给的范围原文，系统会据此调整重点权重。</span>
      </label>

      <p v-if="saveError !== ''" class="error" role="alert" data-testid="save-error">
        {{ saveError }}
      </p>
      <p v-if="savedMessage !== ''" class="success" data-testid="save-status">{{ savedMessage }}</p>

      <div class="form-actions">
        <button type="submit" :disabled="saveDisabled" data-testid="save-settings">
          {{ saving ? '保存中…' : '保存设置' }}
        </button>
      </div>
    </form>
  </section>
</template>

<style scoped>
.setup {
  max-width: 44rem;
  font-family:
    system-ui,
    -apple-system,
    'PingFang SC',
    'Microsoft YaHei',
    sans-serif;
}
.setup-form {
  display: flex;
  flex-direction: column;
  gap: 18px;
}
.group {
  border: 1px solid #e4e7ec;
  border-radius: 10px;
  padding: 12px 16px 14px;
  margin: 0;
}
.group legend {
  font-weight: 700;
  padding: 0 4px;
}
.target-options {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  margin-bottom: 8px;
}
.target-option {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
}
.target-explain p {
  margin: 4px 0;
}
.target-pair {
  color: #475467;
  font-size: 13px;
  margin-left: 6px;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-weight: 600;
}
.field input,
.field textarea,
.budget-row input {
  font: inherit;
  font-weight: 400;
  padding: 8px 10px;
  border: 1px solid #d0d5dd;
  border-radius: 8px;
}
.field textarea {
  resize: vertical;
}
.hint {
  color: #667085;
  font-size: 12px;
  font-weight: 400;
  margin: 0;
}
.budget-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 8px;
}
.budget-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.budget-row input[type='number'] {
  width: 9rem;
}
.unit {
  color: #475467;
  font-size: 13px;
}
.add-row,
.form-actions button {
  font: inherit;
  padding: 8px 14px;
  border-radius: 8px;
  border: 1px solid #d0d5dd;
  background: #fff;
  cursor: pointer;
  align-self: flex-start;
}
.form-actions button {
  background: #2f6fed;
  border-color: #2f6fed;
  color: #fff;
}
.form-actions button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.error {
  color: #d92d20;
  margin: 4px 0 0;
  font-weight: 400;
  font-size: 13px;
}
.success {
  color: #067647;
  margin: 0;
  font-weight: 400;
}
</style>
