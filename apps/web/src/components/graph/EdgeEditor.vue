<script setup lang="ts">
import type { EffectiveEdge } from '@examgraph/engine';
import type { EdgeEdit, KnowledgeNode } from '@examgraph/schema';
import { computed, ref, watch } from 'vue';

import { formatEvidencePages, nextToggleType } from '../../lib/edge-edits.js';

export interface EdgeDraftSummary {
  summary: string;
  expectedBefore: number;
  expectedAfter: number;
  taskDelta: number | null;
}

const props = defineProps<{
  mode: 'idle' | 'edge' | 'add';
  edge: EffectiveEdge | null;
  nodes: readonly KnowledgeNode[];
  draft: EdgeDraftSummary | null;
  busy: boolean;
  cycleError: string;
  conflictMessage: string;
}>();

const emit = defineEmits<{
  action: [edit: EdgeEdit];
  previewAdd: [payload: { source: string; target: string; type: 'hard' | 'soft'; why: string }];
  confirmDraft: [];
  cancelDraft: [];
  close: [];
}>();

const sourceId = ref('');
const targetId = ref('');
const newType = ref<'hard' | 'soft'>('hard');
const newWhy = ref('');

watch(
  () => [props.mode, props.nodes.length] as const,
  ([mode]) => {
    if (mode !== 'add') return;
    if (sourceId.value === '' && props.nodes.length > 0) sourceId.value = props.nodes[0]!.id;
    if (targetId.value === '' && props.nodes.length > 1) targetId.value = props.nodes[1]!.id;
  },
  { immediate: true },
);

const nodeTitleById = computed(() => new Map(props.nodes.map((node) => [node.id, node.title])));
const titleOf = (id: string): string => nodeTitleById.value.get(id) ?? id;

const evidenceText = computed(() =>
  props.edge === null ? '' : formatEvidencePages(props.edge),
);

const edgeTypeLabel = computed(() => {
  if (props.edge === null) return '';
  if (props.edge.type === 'hard') return '硬依赖';
  if (props.edge.type === 'soft') return '软依赖';
  return '关联参考';
});

const toggleTargetType = computed<'hard' | 'soft'>(() =>
  props.edge === null ? 'hard' : nextToggleType(props.edge.type),
);

const toggleLabel = computed(() =>
  toggleTargetType.value === 'hard' ? '切为硬依赖' : '切为软依赖',
);

const expectedDelta = computed(() => {
  if (props.draft === null) return '';
  const delta = Math.round((props.draft.expectedAfter - props.draft.expectedBefore) * 100) / 100;
  return delta > 0 ? `+${delta}` : `${delta}`;
});

function submitAdd(): void {
  if (sourceId.value === '' || targetId.value === '') return;
  emit('previewAdd', {
    source: sourceId.value,
    target: targetId.value,
    type: newType.value,
    why: newWhy.value,
  });
}
</script>

<template>
  <aside
    v-if="mode !== 'idle'"
    class="edge-editor"
    data-testid="edge-editor"
    role="region"
    :aria-label="mode === 'add' ? '新增先修边' : '边编辑面板'"
  >
    <header class="edge-editor-header">
      <div v-if="mode === 'edge' && edge !== null" class="edge-heading">
        <strong data-testid="edge-title">{{ titleOf(edge.source) }} → {{ titleOf(edge.target) }}</strong>
        <span class="badge" :class="`type-${edge.type}`" data-testid="edge-type">{{ edgeTypeLabel }}</span>
        <span v-if="edge.confirmed" class="badge confirmed" data-testid="edge-confirmed">已确认</span>
      </div>
      <strong v-else>新增先修边</strong>
      <button type="button" class="ghost" data-testid="edge-editor-close" @click="emit('close')">
        关闭
      </button>
    </header>

    <div v-if="mode === 'edge' && edge !== null" class="edge-details">
      <p data-testid="edge-why">
        <span class="label">依据理由：</span>{{ edge.why.trim() || '模型未提供原因' }}
      </p>
      <p data-testid="edge-confidence">
        <span class="label">置信度：</span>{{ Math.round(edge.confidence * 100) }}%
      </p>
      <p data-testid="edge-evidence-pages">
        <span class="label">证据页码：</span>{{ evidenceText }}
      </p>

      <div class="edge-actions">
        <button
          type="button"
          data-testid="edge-action-confirm"
          :disabled="busy || edge.confirmed"
          @click="emit('action', { action: 'confirm' })"
        >
          确认
        </button>
        <button
          type="button"
          data-testid="edge-action-toggle-type"
          :disabled="busy"
          @click="emit('action', { action: 'setType', type: toggleTargetType })"
        >
          {{ toggleLabel }}
        </button>
        <button
          type="button"
          data-testid="edge-action-reverse"
          :disabled="busy"
          @click="emit('action', { action: 'reverse' })"
        >
          反向
        </button>
        <button
          type="button"
          class="danger"
          data-testid="edge-action-delete"
          :disabled="busy"
          @click="emit('action', { action: 'delete' })"
        >
          删除
        </button>
      </div>
    </div>

    <form v-else-if="mode === 'add'" class="add-form" data-testid="edge-add-form" @submit.prevent="submitAdd">
      <label>
        <span>前置源节点</span>
        <select v-model="sourceId" data-testid="add-edge-source" :disabled="busy">
          <option v-for="node in nodes" :key="node.id" :value="node.id">
            {{ node.title }}（{{ node.id }}）
          </option>
        </select>
      </label>
      <label>
        <span>目标节点</span>
        <select v-model="targetId" data-testid="add-edge-target" :disabled="busy">
          <option v-for="node in nodes" :key="node.id" :value="node.id">
            {{ node.title }}（{{ node.id }}）
          </option>
        </select>
      </label>
      <label>
        <span>依赖类型</span>
        <select v-model="newType" data-testid="add-edge-type" :disabled="busy">
          <option value="hard">硬依赖</option>
          <option value="soft">软依赖</option>
        </select>
      </label>
      <label class="wide">
        <span>先修理由</span>
        <input
          v-model="newWhy"
          type="text"
          placeholder="可选：说明为何需要该先修关系"
          data-testid="add-edge-why"
          :disabled="busy"
        />
      </label>
      <div class="add-submit">
        <button type="submit" class="primary" data-testid="add-edge-preview" :disabled="busy">
          预览新增边
        </button>
      </div>
    </form>

    <div v-if="cycleError !== ''" class="inline-alert error" role="alert" data-testid="edge-cycle-error">
      {{ cycleError }}
    </div>

    <div v-if="conflictMessage !== ''" class="inline-alert warn" role="alert" data-testid="edge-conflict">
      {{ conflictMessage }}
    </div>

    <section v-if="draft !== null" class="draft-preview" data-testid="edge-draft-preview">
      <p>
        <strong>改动预览：</strong>{{ draft.summary }}
      </p>
      <p class="draft-metrics">
        预计分 {{ draft.expectedBefore }} → {{ draft.expectedAfter }}（{{ expectedDelta }} 分）
        <template v-if="draft.taskDelta !== null">
          · 主线任务 {{ draft.taskDelta >= 0 ? `+${draft.taskDelta}` : draft.taskDelta }} 项
        </template>
      </p>
      <div class="draft-actions">
        <button
          type="button"
          class="primary"
          data-testid="edge-draft-confirm"
          :disabled="busy"
          @click="emit('confirmDraft')"
        >
          确认提交
        </button>
        <button type="button" data-testid="edge-draft-cancel" :disabled="busy" @click="emit('cancelDraft')">
          取消
        </button>
      </div>
    </section>
  </aside>
</template>

<style scoped>
.edge-editor {
  margin-top: 10px;
  border: 1px solid #d0d5dd;
  border-radius: 10px;
  padding: 12px 14px;
  background: #fff;
  font-size: 13px;
  box-shadow: 0 4px 12px rgba(16, 24, 40, 0.06);
}
.edge-editor-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}
.edge-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.badge {
  border-radius: 999px;
  padding: 1px 8px;
  font-size: 11px;
  font-weight: 600;
  background: #f2f4f7;
  color: #344054;
}
.badge.type-hard {
  background: #fef3f2;
  color: #b42318;
}
.badge.type-soft {
  background: #fffaeb;
  color: #b54708;
}
.badge.confirmed {
  background: #ecfdf3;
  color: #027a48;
}
.edge-details p {
  margin: 4px 0;
  color: #344054;
}
.label {
  color: #667085;
}
.edge-actions,
.draft-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}
button {
  border: 1px solid #d0d5dd;
  border-radius: 8px;
  background: #fff;
  color: #344054;
  padding: 6px 12px;
  font-size: 13px;
  cursor: pointer;
}
button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
button.primary {
  border-color: #2563eb;
  background: #2563eb;
  color: #fff;
}
button.danger {
  border-color: #f04438;
  color: #b42318;
}
button.ghost {
  padding: 4px 8px;
  font-size: 12px;
}
.add-form {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 8px 12px;
  align-items: end;
}
.add-form label {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: #475467;
}
.add-form label.wide {
  grid-column: 1 / -1;
}
.add-form select,
.add-form input {
  border: 1px solid #d0d5dd;
  border-radius: 8px;
  padding: 6px 8px;
  font-size: 13px;
  background: #fff;
}
.add-submit {
  display: flex;
  justify-content: flex-start;
}
.inline-alert {
  margin-top: 10px;
  border-radius: 8px;
  padding: 8px 10px;
  font-size: 12px;
}
.inline-alert.error {
  color: #b42318;
  background: #fef3f2;
  border: 1px solid #fecdca;
}
.inline-alert.warn {
  color: #b54708;
  background: #fffaeb;
  border: 1px solid #fedf89;
}
.draft-preview {
  margin-top: 10px;
  border: 1px solid #bfdbfe;
  background: #eff6ff;
  border-radius: 8px;
  padding: 10px 12px;
}
.draft-preview p {
  margin: 0 0 4px;
  color: #1e3a8a;
}
.draft-metrics {
  font-size: 12px;
}
</style>
