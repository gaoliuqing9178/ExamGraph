<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useRoute } from 'vue-router';

import { getApiClient } from '../api/client.js';
import type { SseEvent, SseStatus, SseSubscription } from '../api/sse.js';
import {
  MONTHLY_CHAR_QUOTA,
  MONTHLY_TOKEN_QUOTA,
  PIPELINE_STAGES,
  alignWithGraphNodes,
  applyImportEvent,
  createImportProgressState,
  usagePercent,
  type AssetStatus,
  type ImportProgressState,
} from '../lib/import-progress.js';
import { useUiStore } from '../stores/ui.js';

const route = useRoute();
const ui = useUiStore();

const courseId = computed(() => String(route.params.id ?? ''));
const jobId = computed(() => String(route.params.jobId ?? ''));
const paramsText = computed(() =>
  JSON.stringify({
    id: route.params.id ?? null,
    jobId: route.params.jobId ?? null,
    nodeId: route.params.nodeId ?? null,
  }),
);

const state = ref<ImportProgressState>(createImportProgressState());
const cursor = ref<string | null>(null);
const connectionStatus = ref<SseStatus>('connecting');
const connectionFailed = ref(false);
const logs = ref<string[]>([]);
let subscription: SseSubscription | null = null;
let disposed = false;
let aligning = false;

const statusLabels: Record<SseStatus, string> = {
  connecting: '连接中',
  open: '已连接',
  reconnecting: '重连中',
  closed: '已关闭',
};

const displayStatus = computed(() => {
  if (state.value.done) return '已完成';
  if (state.value.graphReady) return '图谱已就绪（后续资产生成中）';
  return statusLabels[connectionStatus.value];
});
const isFailed = computed(() => state.value.failed || connectionFailed.value);
const failureMessage = computed(() => {
  if (state.value.failed) return state.value.stageMessage || '导入失败，请重试';
  if (connectionFailed.value) return '事件连接已关闭，请重试';
  return '';
});

const tokenPercent = computed(() => usagePercent(state.value.tokens, MONTHLY_TOKEN_QUOTA));
const charPercent = computed(() => usagePercent(state.value.chars, MONTHLY_CHAR_QUOTA));
const tokenPercentRounded = computed(() => Number(tokenPercent.value.toFixed(2)));
const charPercentRounded = computed(() => Number(charPercent.value.toFixed(2)));
const nodeList = computed(() => Object.values(state.value.nodes));
const assetList = computed(() => Object.values(state.value.assets));

const ASSET_KIND_LABELS: Record<string, string> = {
  audio: '音频',
  diagram: '图表',
  lecture: '讲义',
  quiz: '题目',
};

function assetKindLabel(kind: string): string {
  return ASSET_KIND_LABELS[kind] ?? kind;
}

function assetsForNode(nodeId: string): AssetStatus[] {
  return Object.values(state.value.assets).filter((asset) => asset.nodeId === nodeId);
}

function stageProgressText(progress: number): string {
  return `${Math.round(progress * 100)}%`;
}

function push(line: string): void {
  logs.value = [...logs.value, line];
}

function handleStatus(next: SseStatus, info: { attempts: number; lastEventId: string | null }): void {
  if (disposed) return;
  connectionStatus.value = next;
  ui.setConnection({ status: next, attempts: info.attempts, lastEventId: info.lastEventId });
  if (next === 'open' && info.attempts > 0) {
    connectionFailed.value = false;
    push(`已重连（失败 ${info.attempts} 次后恢复），Last-Event-ID=${info.lastEventId ?? '无'}`);
  } else if (next === 'reconnecting') {
    push(`连接中断，准备重连（已失败 ${info.attempts} 次）`);
  } else if (next === 'open') {
    connectionFailed.value = false;
    push('连接已建立');
  } else if (next === 'closed' && !state.value.done) {
    connectionFailed.value = true;
    push('连接已关闭');
  }
}

async function alignFinalGraph(closeAfter = true): Promise<void> {
  if (aligning) return;
  aligning = true;
  try {
    const graph = await getApiClient().getGraph(courseId.value);
    if (!disposed) {
      state.value = alignWithGraphNodes(state.value, graph.nodes);
    }
  } catch (error) {
    push(`最终图谱对齐失败：${error instanceof Error ? error.message : String(error)}`);
  } finally {
    aligning = false;
    if (closeAfter && !disposed) {
      const current = subscription;
      subscription = null;
      current?.close();
    }
  }
}

function handleEvent(event: SseEvent): void {
  if (disposed) return;
  const prevGraphReady = state.value.graphReady;
  push(`事件 ${event.event} #${event.id ?? '-'}：${event.data}`);
  if (event.id !== null) cursor.value = event.id;
  state.value = applyImportEvent(state.value, event.event, event.data);
  if (!prevGraphReady && state.value.graphReady && event.event !== 'done') {
    void alignFinalGraph(false);
  }
  if (event.event === 'done') {
    void alignFinalGraph(true);
  }
}

function startSubscription(): void {
  subscription = getApiClient().subscribeJobEvents(jobId.value, {
    onEvent: handleEvent,
    onStatusChange: handleStatus,
  });
}

function retry(): void {
  if (disposed) return;
  const previous = subscription;
  subscription = null;
  previous?.close();
  state.value = createImportProgressState();
  cursor.value = null;
  connectionFailed.value = false;
  connectionStatus.value = 'connecting';
  push('重试：从 seq 0 重新订阅');
  startSubscription();
}

onMounted(() => {
  disposed = false;
  startSubscription();
});

onUnmounted(() => {
  disposed = true;
  const current = subscription;
  subscription = null;
  current?.close();
});
</script>

<template>
  <section class="import-progress" data-testid="route-view" data-route="import">
    <header class="import-header">
      <h1>导入进度</h1>
      <p class="meta">
        jobId：<span data-testid="job-id">{{ jobId }}</span>
        · 连接状态：<span data-testid="sse-status">{{ displayStatus }}</span>
        · 最新游标：<span data-testid="last-cursor">{{ cursor ?? '-' }}</span>
      </p>
      <pre class="route-params" data-testid="route-params">{{ paramsText }}</pre>
    </header>

    <div v-if="state.graphReady && !state.done" class="ready-panel" role="status" data-testid="graph-ready-banner">
      <strong>图谱已就绪，可先设置备考参数或开始微测；</strong>
      <span>讲义、题库与音视频资产仍在后台生成，全部完成后父任务将标记为完成。</span>
      <RouterLink :to="{ name: 'setup', params: { id: courseId } }" data-testid="go-setup-link">
        前往设置
      </RouterLink>
      <RouterLink :to="{ name: 'quiz', params: { id: courseId } }" data-testid="go-quiz-link">
        前往诊断微测
      </RouterLink>
    </div>

    <div v-if="isFailed" class="failure-panel" role="alert" data-testid="import-failed">
      <strong>导入遇到问题：</strong>
      <span>{{ failureMessage }}</span>
      <button type="button" data-testid="retry-import" @click="retry">重试</button>
    </div>

    <section class="panel" aria-labelledby="stage-title">
      <h2 id="stage-title">阶段进度（S1–S12）</h2>
      <ol class="stage-timeline" data-testid="stage-timeline">
        <li
          v-for="stage in PIPELINE_STAGES"
          :key="stage.id"
          class="stage-item"
          :class="state.stageStates[stage.id]"
          data-testid="stage-item"
          :data-stage="stage.id"
          :data-state="state.stageStates[stage.id] ?? 'pending'"
          :aria-current="state.currentStage === stage.id ? 'step' : undefined"
        >
          <span class="stage-id">{{ stage.id }}</span>
          <span class="stage-label">{{ stage.label }}</span>
          <span class="stage-state">{{ state.stageStates[stage.id] ?? 'pending' }}</span>
        </li>
      </ol>
      <p v-if="state.currentStage !== null" class="stage-detail" data-testid="stage-detail">
        当前阶段：{{ state.currentStage }} · {{ stageProgressText(state.stageProgress) }}
        <span v-if="state.stageMessage !== ''"> · {{ state.stageMessage }}</span>
      </p>
    </section>

    <div class="two-columns">
      <section class="panel" aria-labelledby="nodes-title">
        <h2 id="nodes-title">知识点预览（{{ nodeList.length }}）</h2>
        <p v-if="state.aligned" class="aligned" data-testid="graph-aligned">
          已按最终图谱对齐（{{ nodeList.length }} 个节点）
        </p>
        <p v-if="nodeList.length === 0" class="muted">等待知识点预览…</p>
        <ul v-else class="node-list" data-testid="node-preview">
          <li
            v-for="node in nodeList"
            :key="node.id"
            class="node-item"
            data-testid="node-item"
            :data-node-id="node.id"
          >
            <span class="node-title">{{ node.title }}</span>
            <span class="node-id">{{ node.id }}</span>
            <span v-for="asset in assetsForNode(node.id)" :key="`${asset.kind}:${asset.nodeId}`" class="asset-badge" :class="asset.status" data-testid="node-asset-badge">
              {{ assetKindLabel(asset.kind) }} {{ asset.status === 'ready' ? '已就绪' : '生成失败' }}
            </span>
          </li>
        </ul>
      </section>

      <section class="panel" aria-labelledby="usage-title">
        <h2 id="usage-title">用量与预算</h2>
        <div class="usage-row">
          <div class="usage-head">
            <span>Token</span>
            <strong data-testid="usage-tokens">{{ state.tokens }}</strong>
            <span>/ {{ MONTHLY_TOKEN_QUOTA }}</span>
            <span class="percent" data-testid="usage-token-percent">
              {{ tokenPercent.toFixed(2) }}%
            </span>
          </div>
          <div
            class="usage-track"
            role="progressbar"
            aria-label="Token 预算使用"
            aria-valuemin="0"
            aria-valuemax="100"
            :aria-valuenow="tokenPercentRounded"
            data-testid="usage-token-bar"
          >
            <div class="usage-fill" :style="{ width: `${Math.min(100, tokenPercent)}%` }" />
          </div>
        </div>
        <div class="usage-row">
          <div class="usage-head">
            <span>字符</span>
            <strong data-testid="usage-chars">{{ state.chars }}</strong>
            <span>/ {{ MONTHLY_CHAR_QUOTA }}</span>
            <span class="percent" data-testid="usage-char-percent">
              {{ charPercent.toFixed(2) }}%
            </span>
          </div>
          <div
            class="usage-track"
            role="progressbar"
            aria-label="字符预算使用"
            aria-valuemin="0"
            aria-valuemax="100"
            :aria-valuenow="charPercentRounded"
            data-testid="usage-char-bar"
          >
            <div class="usage-fill" :style="{ width: `${Math.min(100, charPercent)}%` }" />
          </div>
        </div>
      </section>
    </div>

    <div class="two-columns">
      <section class="panel" aria-labelledby="assets-title">
        <h2 id="assets-title">资产状态</h2>
        <p v-if="assetList.length === 0" class="muted">暂无资产事件</p>
        <ul v-else class="asset-list" data-testid="asset-list">
          <li
            v-for="asset in assetList"
            :key="`${asset.kind}:${asset.nodeId}`"
            class="asset-item"
            :class="asset.status"
            data-testid="asset-item"
            :data-kind="asset.kind"
            :data-node-id="asset.nodeId"
            :data-status="asset.status"
          >
            {{ assetKindLabel(asset.kind) }} · {{ asset.nodeId }} ·
            {{ asset.status === 'ready' ? '已就绪' : '生成失败' }}
            <span v-if="asset.reason !== undefined">（{{ asset.reason }}）</span>
            <span v-if="asset.degraded === true">已降级</span>
          </li>
        </ul>
      </section>

      <section class="panel" aria-labelledby="warnings-title">
        <h2 id="warnings-title">告警</h2>
        <p v-if="state.warnings.length === 0" class="muted">暂无告警</p>
        <ul v-else class="warning-list" data-testid="warning-list">
          <li v-for="(warning, index) in state.warnings" :key="index" data-testid="warning-item">
            {{ warning.code }}：{{ warning.message }}
          </li>
        </ul>
      </section>
    </div>

    <section class="panel" aria-labelledby="log-title">
      <h2 id="log-title">事件日志</h2>
      <ol class="sse-log" data-testid="sse-log">
        <li v-for="(line, index) in logs" :key="index">{{ line }}</li>
      </ol>
    </section>
  </section>
</template>

<style scoped>
.import-progress {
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
.meta {
  color: #475467;
  font-size: 13px;
}
.route-params {
  color: #667085;
  font-size: 12px;
  white-space: pre-wrap;
  margin: 0;
}
.ready-panel {
  display: flex;
  gap: 10px;
  align-items: center;
  flex-wrap: wrap;
  border: 1px solid #abefc6;
  background: #ecfdf3;
  color: #067647;
  border-radius: 8px;
  padding: 10px 14px;
}
.ready-panel a {
  color: #065f46;
  font-weight: 600;
  text-decoration: underline;
}
.failure-panel {
  display: flex;
  gap: 10px;
  align-items: center;
  flex-wrap: wrap;
  border: 1px solid #fda29b;
  background: #fef3f2;
  color: #b42318;
  border-radius: 8px;
  padding: 10px 14px;
}
.failure-panel button {
  font: inherit;
  padding: 6px 12px;
  border-radius: 6px;
  border: 1px solid #d92d20;
  background: #fff;
  color: #b42318;
  cursor: pointer;
}
.panel {
  border: 1px solid #e4e7ec;
  border-radius: 10px;
  padding: 12px 16px;
  min-width: 0;
}
.panel h2 {
  font-size: 15px;
  margin: 0 0 10px;
}
.two-columns {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 16px;
}
.stage-timeline {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 6px;
}
.stage-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  border: 1px solid #e4e7ec;
  border-radius: 6px;
  padding: 6px 8px;
  font-size: 12px;
  background: #fcfcfd;
}
.stage-item.running {
  border-color: #2f6fed;
  background: #eef4ff;
}
.stage-item.completed {
  border-color: #b7e4c7;
  background: #eefaf2;
}
.stage-item.failed {
  border-color: #fda29b;
  background: #fef3f2;
}
.stage-id {
  font-weight: 700;
}
.stage-state {
  color: #667085;
  font-size: 11px;
}
.stage-detail {
  margin: 8px 0 0;
  color: #344054;
  font-size: 13px;
}
.aligned {
  color: #067647;
  font-size: 13px;
  margin: 0 0 8px;
}
.muted {
  color: #667085;
  font-size: 13px;
}
.node-list,
.asset-list,
.warning-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 13px;
}
.node-item {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 10px;
  align-items: baseline;
  border-bottom: 1px dashed #eef2f7;
  padding-bottom: 4px;
}
.node-title {
  font-weight: 600;
}
.node-id {
  color: #667085;
  font-size: 12px;
}
.asset-badge {
  font-size: 11px;
  border-radius: 999px;
  padding: 1px 8px;
  background: #eef2f7;
}
.asset-badge.ready {
  background: #e7f6ec;
  color: #067647;
}
.asset-badge.failed {
  background: #fdecec;
  color: #b42318;
}
.usage-row + .usage-row {
  margin-top: 12px;
}
.usage-head {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: baseline;
  font-size: 13px;
  margin-bottom: 4px;
}
.percent {
  margin-left: auto;
  color: #344054;
}
.usage-track {
  height: 8px;
  border-radius: 999px;
  background: #eef2f7;
  overflow: hidden;
}
.usage-fill {
  height: 100%;
  background: #2f6fed;
}
.asset-item.failed {
  color: #b42318;
}
.asset-item.ready {
  color: #067647;
}
.sse-log {
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 12px;
  line-height: 1.6;
  max-height: 220px;
  overflow: auto;
  margin: 0;
  padding-left: 20px;
}
</style>
