<script setup lang="ts">
import { buildEffectiveGraph, type EffectiveEdge } from '@examgraph/engine';
import type {
  CourseGraph,
  EdgeEdit,
  KnowledgeNode,
  Plan,
  UserEdits,
  UserStudyState,
} from '@examgraph/schema';
import {
  Handle,
  Position,
  VueFlow,
  useVueFlow,
  type Edge,
  type EdgeMouseEvent,
  type Node,
} from '@vue-flow/core';
import '@vue-flow/core/dist/style.css';
import { computed, nextTick, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';

import { getApiClient } from '../api/client.js';
import EdgeEditor, { type EdgeDraftSummary } from '../components/graph/EdgeEditor.vue';
import {
  buildChapterAggregates,
  computeHighlight,
  fallbackLayout,
  layoutWithElk,
  masteryBand,
  masteryOf,
  nodeVisualSize,
  topologicalOrder,
  type ChapterAggregate,
  type LayoutEdge,
  type LayoutNode,
  type LayoutPosition,
} from '../components/graph/Aggregate.js';
import {
  buildAddEdgeDraft,
  buildEdgeEditDraft,
  cloneStudyState,
  extractCycleFromError,
  formatCycleToast,
  stableEditsHash,
} from '../lib/edge-edits.js';
import { paramsFromState } from '../lib/plan.js';
import { useUiStore } from '../stores/ui.js';

type GraphLevel = 'chapter' | 'node';

interface GraphNodeData {
  nodeId: string;
  chapterId: string;
  title: string;
  weight: number;
  mastery: number;
  masteryBand: 'red' | 'yellow' | 'green';
  selected: boolean;
  highlighted: boolean;
  dimmed: boolean;
  order: number;
  kind: 'node' | 'chapter';
  nodeCount: number;
  minutes: number;
  summary: string;
  crossHardIn: number;
  crossHardOut: number;
  containsSelected: boolean;
}

type FlowNode = Node<GraphNodeData>;

const route = useRoute();
const ui = useUiStore();
const { fitView } = useVueFlow();
const startedAt = globalThis.performance?.now?.() ?? Date.now();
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
const loading = ref(true);
const loadError = ref('');
const level = ref<GraphLevel>('node');
const selectedNodeId = ref<string | null>(null);
const selectedChapterId = ref<string | null>(null);
const focusedChapterId = ref<string | null>(null);
const positions = ref<Record<string, LayoutPosition>>({});
const layoutToken = ref(0);
const layoutMode = ref<'fallback' | 'elk'>('fallback');
const userAdjustedViewport = ref(false);
let applyingFit = false;
const renderMs = ref<number | null>(null);

interface ActiveDraft {
  summary: string;
  nextEdits: UserEdits;
  baselineEditsHash: string;
  expectedBefore: number;
  expectedAfter: number;
  taskDelta: number | null;
}

const editorMode = ref<'idle' | 'edge' | 'add'>('idle');
const selectedEdgeId = ref<string | null>(null);
const draft = ref<ActiveDraft | null>(null);
const editorBusy = ref(false);
const cycleError = ref('');
const conflictMessage = ref('');
const currentPlan = ref<Plan | null>(null);
const replanBanner = ref<{ ms: number; text: string } | null>(null);

const EMPTY_EDITS: UserEdits = {
  edges: {},
  addedEdges: [],
  nodes: {},
  forcedInclude: [],
  diagramOverride: {},
};

const activeSoftMode = computed<'discount' | 'promote'>(() =>
  state.value === null ? 'discount' : paramsFromState(state.value).softMode,
);

const effectiveEdges = computed<EffectiveEdge[]>(() => {
  if (graph.value === null) return [];
  const edits = state.value?.edits ?? EMPTY_EDITS;
  return [...buildEffectiveGraph(graph.value, edits, { softMode: activeSoftMode.value }).edges];
});

const effectiveGraph = computed<CourseGraph | null>(() => {
  if (graph.value === null) return null;
  return { ...graph.value, edges: effectiveEdges.value };
});

const selectedEdge = computed<EffectiveEdge | null>(() =>
  selectedEdgeId.value === null
    ? null
    : (effectiveEdges.value.find((edge) => edge.id === selectedEdgeId.value) ?? null),
);

const draftSummary = computed<EdgeDraftSummary | null>(() =>
  draft.value === null
    ? null
    : {
        summary: draft.value.summary,
        expectedBefore: draft.value.expectedBefore,
        expectedAfter: draft.value.expectedAfter,
        taskDelta: draft.value.taskDelta,
      },
);

const nodeStates = computed(() => state.value?.nodeStates ?? {});
const chapterModel = computed(() =>
  effectiveGraph.value === null
    ? { chapters: [], edges: [] }
    : buildChapterAggregates(effectiveGraph.value, nodeStates.value),
);
const orderList = computed(() =>
  effectiveGraph.value === null ? [] : topologicalOrder(effectiveGraph.value),
);
const orderIndex = computed(() => new Map(orderList.value.map((id, index) => [id, index + 1])));
const highlight = computed(() =>
  effectiveGraph.value === null
    ? { selected: null, upstream: [], downstream: [], highlighted: [], edges: [] }
    : computeHighlight(effectiveGraph.value, selectedNodeId.value),
);
const highlightSet = computed(() => new Set(highlight.value.highlighted));
const highlightEdgeSet = computed(() => new Set(highlight.value.edges));

const visibleNodes = computed<KnowledgeNode[]>(() => {
  if (graph.value === null) return [];
  if (focusedChapterId.value === null) return graph.value.nodes;
  return graph.value.nodes.filter((node) => node.chapterId === focusedChapterId.value);
});

const visibleChapters = computed<ChapterAggregate[]>(() => chapterModel.value.chapters);

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function nodeTitle(nodeId: string): string {
  return graph.value?.nodes.find((node) => node.id === nodeId)?.title ?? nodeId;
}

function chapterTitle(chapterId: string): string {
  return chapterModel.value.chapters.find((chapter) => chapter.chapterId === chapterId)?.title ?? chapterId;
}

function layoutNodesForCurrentView(): LayoutNode[] {
  if (level.value === 'chapter') {
    return visibleChapters.value.map((chapter) => ({
      id: chapter.id,
      width: Math.round(196 + Math.min(64, chapter.weight * 0.4)),
      height: 104,
    }));
  }
  return visibleNodes.value.map((node) => {
    const size = nodeVisualSize(node);
    return { id: node.id, width: size.width, height: size.height };
  });
}

function layoutEdgesForCurrentView(): LayoutEdge[] {
  if (level.value === 'chapter') {
    return chapterModel.value.edges.map((edge) => ({
      id: edge.id,
      source: `chapter:${edge.sourceChapterId}`,
      target: `chapter:${edge.targetChapterId}`,
    }));
  }
  if (effectiveGraph.value === null) return [];
  const visibleIds = new Set(visibleNodes.value.map((node) => node.id));
  return effectiveGraph.value.edges
    .filter((edge) => visibleIds.has(edge.source) && visibleIds.has(edge.target))
    .map((edge) => ({ id: edge.id, source: edge.source, target: edge.target }));
}

function handleMoveStart(): void {
  if (!applyingFit) userAdjustedViewport.value = true;
}

function applyElk(token: number, nodes: readonly LayoutNode[], edges: readonly LayoutEdge[]): void {
  void layoutWithElk(nodes, edges)
    .then(async (elkPositions) => {
      if (token !== layoutToken.value || elkPositions.size === 0) return;
      positions.value = { ...positions.value, ...Object.fromEntries(elkPositions) };
      await nextTick();
      if (token !== layoutToken.value) return;
      if (!userAdjustedViewport.value) {
        applyingFit = true;
        try {
          await fitView({ padding: 0.1, duration: 0 });
          await nextTick();
        } finally {
          applyingFit = false;
        }
      }
      if (token === layoutToken.value) layoutMode.value = 'elk';
    })
    .catch(() => {
      // 保留首屏兜底布局
    });
}

function recomputeLayout(): void {
  layoutToken.value += 1;
  layoutMode.value = 'fallback';
  userAdjustedViewport.value = false;
  const token = layoutToken.value;
  const nodes = layoutNodesForCurrentView();
  const edges = layoutEdgesForCurrentView();
  positions.value = Object.fromEntries(fallbackLayout(nodes, edges));
  applyElk(token, nodes, edges);
}

const flowNodes = computed<FlowNode[]>(() => {
  if (level.value === 'chapter') {
    const incoming = new Map<string, number>();
    const outgoing = new Map<string, number>();
    for (const edge of chapterModel.value.edges) {
      outgoing.set(edge.sourceChapterId, (outgoing.get(edge.sourceChapterId) ?? 0) + edge.count);
      incoming.set(edge.targetChapterId, (incoming.get(edge.targetChapterId) ?? 0) + edge.count);
    }
    return visibleChapters.value.map((chapter) => {
      const position = positions.value[chapter.id] ?? { x: 0, y: 0 };
      const containsSelected =
        selectedNodeId.value !== null && chapter.nodeIds.includes(selectedNodeId.value);
      const selected = selectedChapterId.value === chapter.chapterId || containsSelected;
      const data: GraphNodeData = {
        nodeId: chapter.id,
        chapterId: chapter.chapterId,
        title: chapter.title,
        weight: Math.round(chapter.weight * 100) / 100,
        mastery: Math.round(chapter.mastery * 1000) / 1000,
        masteryBand: masteryBand(chapter.mastery),
        selected,
        highlighted: selected,
        dimmed: false,
        order: chapter.order + 1,
        kind: 'chapter',
        nodeCount: chapter.nodeCount,
        minutes: 0,
        summary: `${chapter.nodeCount} 个节点`,
        crossHardIn: incoming.get(chapter.chapterId) ?? 0,
        crossHardOut: outgoing.get(chapter.chapterId) ?? 0,
        containsSelected,
      };
      return {
        id: chapter.id,
        type: 'course',
        position,
        data,
        draggable: false,
        selectable: false,
      };
    });
  }
  const hasSelection = selectedNodeId.value !== null;
  return visibleNodes.value.map((node) => {
    const position = positions.value[node.id] ?? { x: 0, y: 0 };
    const size = nodeVisualSize(node);
    const mastery = masteryOf(nodeStates.value, node.id);
    const selected = selectedNodeId.value === node.id;
    const highlighted = !hasSelection || highlightSet.value.has(node.id);
    const data: GraphNodeData = {
      nodeId: node.id,
      chapterId: node.chapterId,
      title: node.title,
      weight: node.weight.value,
      mastery: Math.round(mastery * 1000) / 1000,
      masteryBand: masteryBand(mastery),
      selected,
      highlighted,
      dimmed: hasSelection && !highlighted,
      order: orderIndex.value.get(node.id) ?? 0,
      kind: 'node',
      nodeCount: 1,
      minutes: node.minutes,
      summary: node.summary,
      crossHardIn: 0,
      crossHardOut: 0,
      containsSelected: selected,
    };
    return {
      id: node.id,
      type: 'course',
      position,
      width: size.width,
      height: size.height,
      data,
      draggable: false,
      selectable: false,
    };
  });
});

const flowEdges = computed<Edge[]>(() => {
  if (effectiveGraph.value === null) return [];
  if (level.value === 'chapter') {
    return chapterModel.value.edges.map((edge) => ({
      id: edge.id,
      source: `chapter:${edge.sourceChapterId}`,
      target: `chapter:${edge.targetChapterId}`,
      label: `${edge.count} 条`,
      type: 'smoothstep',
      animated: false,
      style: { stroke: '#475467', strokeWidth: 2, opacity: 0.8 },
      data: { count: edge.count },
    }));
  }
  const visibleIds = new Set(visibleNodes.value.map((node) => node.id));
  return effectiveEdges.value
    .filter((edge) => visibleIds.has(edge.source) && visibleIds.has(edge.target))
    .map((edge) => {
      const isSelected = selectedEdgeId.value === edge.id;
      const active = isSelected || highlightEdgeSet.value.has(edge.id);
      const dim = selectedNodeId.value !== null && !active;
      const stroke = isSelected
        ? '#2563eb'
        : edge.type === 'hard'
          ? '#344054'
          : edge.type === 'soft'
            ? '#667085'
            : '#98a2b3';
      return {
        id: edge.id,
        source: edge.source,
        target: edge.target,
        type: 'smoothstep',
        animated: false,
        interactionWidth: 24,
        class: `editable-edge edge-${edge.type}${isSelected ? ' edge-selected' : ''}`,
        ariaLabel: `${nodeTitle(edge.source)} 到 ${nodeTitle(edge.target)}（${edge.type}）`,
        style: {
          stroke,
          strokeWidth: isSelected ? 3 : active ? 2.5 : 1.5,
          opacity: dim ? 0.08 : active ? 1 : 0.35,
          strokeDasharray:
            edge.type === 'related' || (edge.confidence < 0.5 && !edge.confirmed)
              ? '4 4'
              : undefined,
        },
        data: { edgeId: edge.id, type: edge.type, highlighted: active, confirmed: edge.confirmed },
      } as Edge;
    });
});

function selectNode(nodeId: string): void {
  if (level.value === 'chapter') return;
  const node = graph.value?.nodes.find((entry) => entry.id === nodeId);
  if (node === undefined) return;
  selectedNodeId.value = nodeId;
  selectedChapterId.value = node.chapterId;
}

function selectChapter(chapterId: string): void {
  selectedChapterId.value = chapterId;
}

function switchLevel(next: GraphLevel): void {
  if (next === level.value) return;
  level.value = next;
  if (next === 'chapter') {
    focusedChapterId.value = null;
  } else {
    focusedChapterId.value = null;
  }
  recomputeLayout();
}

function drillDown(): void {
  const chapterId = selectedChapterId.value;
  if (chapterId === null) return;
  level.value = 'node';
  focusedChapterId.value = chapterId;
  recomputeLayout();
}

function clearFocus(): void {
  focusedChapterId.value = null;
  recomputeLayout();
}

function clearSelection(): void {
  selectedNodeId.value = null;
}

function resetEditorAlerts(): void {
  cycleError.value = '';
  conflictMessage.value = '';
}

function openEdgeEditor(edgeId: string): void {
  if (level.value !== 'node' || editorBusy.value) return;
  if (!effectiveEdges.value.some((edge) => edge.id === edgeId)) return;
  selectedEdgeId.value = edgeId;
  editorMode.value = 'edge';
  draft.value = null;
  resetEditorAlerts();
}

function handleEdgeClick(event: EdgeMouseEvent): void {
  openEdgeEditor(event.edge.id);
}

function openAddEdge(): void {
  if (editorBusy.value) return;
  selectedEdgeId.value = null;
  editorMode.value = 'add';
  draft.value = null;
  resetEditorAlerts();
}

function closeEditor(): void {
  if (editorBusy.value) return;
  selectedEdgeId.value = null;
  editorMode.value = 'idle';
  draft.value = null;
  resetEditorAlerts();
}

function cancelDraft(): void {
  if (editorBusy.value) return;
  draft.value = null;
  resetEditorAlerts();
}

async function runDraftPreview(payload: {
  summary: string;
  nextEdits: UserEdits;
  dryRunEdit: Partial<UserEdits>;
  useFullStateForDryRun: boolean;
}): Promise<void> {
  if (state.value === null || editorBusy.value) return;
  editorBusy.value = true;
  resetEditorAlerts();
  try {
    const client = getApiClient();
    const baseline = cloneStudyState(state.value);
    const baselineEditsHash = stableEditsHash(baseline.edits);
    const params = paramsFromState(baseline);
    const previewState = payload.useFullStateForDryRun
      ? { ...baseline, edits: payload.nextEdits }
      : baseline;
    const response = await client.dryRunPlan(
      courseId.value,
      {
        edit: payload.useFullStateForDryRun ? {} : payload.dryRunEdit,
        state: previewState,
        params,
      },
      { silentError: true },
    );
    const taskDelta =
      currentPlan.value === null ? null : response.tasks.length - currentPlan.value.tasks.length;
    draft.value = {
      summary: payload.summary,
      nextEdits: payload.nextEdits,
      baselineEditsHash,
      expectedBefore: Math.round(response.expected.before * 100) / 100,
      expectedAfter: Math.round(response.expected.after * 100) / 100,
      taskDelta,
    };
  } catch (error) {
    draft.value = null;
    const cycle = extractCycleFromError(error);
    if (cycle !== null) {
      const msg = formatCycleToast(cycle, nodeTitle);
      cycleError.value = msg;
      ui.pushToast(msg, 'error');
      return;
    }
    const msg = errorMessage(error);
    cycleError.value = msg;
    ui.pushToast(msg, 'error');
  } finally {
    editorBusy.value = false;
  }
}

async function handleEdgeAction(action: EdgeEdit): Promise<void> {
  if (state.value === null || selectedEdge.value === null) return;
  const built = buildEdgeEditDraft(state.value.edits, selectedEdge.value, action);
  await runDraftPreview(built);
}

async function handlePreviewAdd(input: {
  source: string;
  target: string;
  type: 'hard' | 'soft';
  why: string;
}): Promise<void> {
  if (state.value === null) return;
  const built = buildAddEdgeDraft(state.value.edits, input);
  await runDraftPreview(built);
}

async function confirmDraft(): Promise<void> {
  const activeDraft = draft.value;
  if (activeDraft === null || state.value === null || editorBusy.value) return;
  editorBusy.value = true;
  resetEditorAlerts();
  try {
    const client = getApiClient();
    const latestState = await client.getState(courseId.value);
    if (stableEditsHash(latestState.edits) !== activeDraft.baselineEditsHash) {
      state.value = latestState;
      draft.value = null;
      const msg = '检测到图谱编辑基线已更新，已为你刷新最新状态，请重新预览';
      conflictMessage.value = msg;
      ui.pushToast(msg, 'error');
      recomputeLayout();
      return;
    }
    const commitState: UserStudyState = {
      ...latestState,
      edits: activeDraft.nextEdits,
    };
    const commitStart = globalThis.performance?.now?.() ?? Date.now();
    const nextPlan = await client.createPlan(courseId.value, {
      state: commitState,
      params: paramsFromState(commitState),
    });
    const elapsedMs = Math.max(
      0,
      Math.round((globalThis.performance?.now?.() ?? Date.now()) - commitStart),
    );
    const appliedSummary = activeDraft.summary;
    state.value = commitState;
    currentPlan.value = nextPlan;
    draft.value = null;
    if (selectedEdgeId.value !== null && !effectiveEdges.value.some((edge) => edge.id === selectedEdgeId.value)) {
      selectedEdgeId.value = null;
      editorMode.value = 'idle';
    } else if (editorMode.value === 'add') {
      editorMode.value = 'idle';
    }
    replanBanner.value = {
      ms: elapsedMs,
      text: `计划已重排（${elapsedMs} ms）：${appliedSummary}，预计分 ${Math.round(nextPlan.expected.after * 100) / 100}`,
    };
    ui.pushToast(`已保存并重排（${elapsedMs} ms）`, 'success');
    recomputeLayout();
  } catch (error) {
    const cycle = extractCycleFromError(error);
    if (cycle !== null) {
      const msg = formatCycleToast(cycle, nodeTitle);
      cycleError.value = msg;
      ui.pushToast(msg, 'error');
      draft.value = null;
      return;
    }
    const msg = errorMessage(error);
    cycleError.value = msg;
    ui.pushToast(msg, 'error');
  } finally {
    editorBusy.value = false;
  }
}

const selectedNode = computed(() =>
  selectedNodeId.value === null
    ? null
    : (graph.value?.nodes.find((node) => node.id === selectedNodeId.value) ?? null),
);

const selectedChapter = computed(() =>
  selectedChapterId.value === null
    ? null
    : (chapterModel.value.chapters.find((chapter) => chapter.chapterId === selectedChapterId.value) ??
      null),
);

async function loadGraph(): Promise<void> {
  loading.value = true;
  loadError.value = '';
  renderMs.value = null;
  try {
    const client = getApiClient();
    const [loadedState, loadedGraph] = await Promise.all([
      client.getState(courseId.value),
      client.getGraph(courseId.value),
    ]);
    state.value = loadedState;
    graph.value = loadedGraph;
    recomputeLayout();
    await nextTick();
    renderMs.value = Math.round((globalThis.performance?.now?.() ?? Date.now()) - startedAt);
  } catch (error) {
    loadError.value = errorMessage(error);
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  void loadGraph();
});
</script>

<template>
  <section
    class="graph-page"
    data-testid="route-view"
    data-route="graph"
    :data-level="level"
    :data-selected-node="selectedNodeId ?? ''"
  >
    <pre hidden data-testid="route-params">{{ routeParamsText }}</pre>

    <header class="graph-header">
      <div>
        <h1>依赖画布</h1>
        <p class="lead">章级聚合与节点上下游高亮；实线为硬/软先修，虚线为关联参考。</p>
      </div>
      <div class="level-switch" role="group" aria-label="画布层级">
        <button
          v-if="level === 'node' && graph !== null"
          type="button"
          class="add-edge-trigger"
          data-testid="open-add-edge"
          @click="openAddEdge"
        >
          新增先修边
        </button>
        <button
          type="button"
          data-testid="view-chapter"
          :class="{ active: level === 'chapter' }"
          :aria-pressed="level === 'chapter'"
          @click="switchLevel('chapter')"
        >
          章级聚合
        </button>
        <button
          type="button"
          data-testid="view-section"
          :class="{ active: level === 'node' }"
          :aria-pressed="level === 'node'"
          @click="switchLevel('node')"
        >
          节级节点
        </button>
      </div>
    </header>

    <div
      v-if="replanBanner !== null"
      class="replan-banner"
      role="status"
      data-testid="replan-banner"
      :data-replan-ms="replanBanner.ms"
    >
      {{ replanBanner.text }}
    </div>

    <p v-if="loading" data-testid="graph-loading">正在加载依赖画布…</p>
    <p v-if="loadError !== ''" class="error" role="alert" data-testid="graph-error">
      {{ loadError }}
    </p>

    <template v-if="!loading && loadError === '' && graph !== null">
      <div
        class="graph-canvas-wrapper"
        data-testid="graph-canvas"
        :data-node-count="level === 'chapter' ? visibleChapters.length : visibleNodes.length"
        :data-render-ms="renderMs ?? ''"
        :data-layout="layoutMode"
      >
        <VueFlow
          :nodes="flowNodes"
          :edges="flowEdges"
          :fit-view-on-init="true"
          :min-zoom="0.02"
          :max-zoom="2"
          :nodes-draggable="false"
          :nodes-connectable="false"
          :elements-selectable="false"
          :edges-updatable="false"
          :zoom-on-double-click="false"
          class="graph-flow"
          @move-start="handleMoveStart"
          @edge-click="handleEdgeClick"
        >
          <template #node-course="nodeProps">
            <div
              class="graph-node-card"
              :class="[
                `mastery-${nodeProps.data.masteryBand}`,
                {
                  selected: nodeProps.data.selected,
                  highlighted: nodeProps.data.highlighted && !nodeProps.data.dimmed,
                  dimmed: nodeProps.data.dimmed,
                  chapter: nodeProps.data.kind === 'chapter',
                },
              ]"
              data-testid="graph-node"
              :data-node-id="nodeProps.id"
              :data-chapter-id="nodeProps.data.chapterId"
              :data-kind="nodeProps.data.kind"
              :data-selected="nodeProps.data.selected ? 'true' : 'false'"
              :data-highlighted="nodeProps.data.highlighted && !nodeProps.data.dimmed ? 'true' : 'false'"
              :data-dimmed="nodeProps.data.dimmed ? 'true' : 'false'"
              :data-weight="nodeProps.data.weight"
              :data-mastery="nodeProps.data.mastery"
              :data-order="nodeProps.data.order"
              :data-contains-selected="nodeProps.data.containsSelected ? 'true' : 'false'"
              :data-cross-hard-in="nodeProps.data.crossHardIn"
              :data-cross-hard-out="nodeProps.data.crossHardOut"
              :style="{
                width: `${nodeProps.data.kind === 'chapter' ? Math.round(196 + Math.min(64, nodeProps.data.weight * 0.4)) : Math.round(168 + Math.min(100, nodeProps.data.weight) * 0.72)}px`,
                height: `${nodeProps.data.kind === 'chapter' ? 104 : Math.round(88 + Math.min(100, nodeProps.data.weight) * 0.24)}px`,
                borderWidth: `${Math.max(2, Math.round(Math.min(100, nodeProps.data.weight) / 22))}px`,
              }"
              @click.stop="nodeProps.data.kind === 'chapter' ? selectChapter(nodeProps.data.chapterId) : selectNode(nodeProps.id)"
            >
              <Handle type="target" :position="Position.Left" class="graph-handle" />
              <div class="node-top">
                <span class="order-badge" data-testid="order-badge">
                  {{ nodeProps.data.kind === 'chapter' ? `章 ${nodeProps.data.order}` : `#${nodeProps.data.order}` }}
                </span>
                <span class="weight-badge">W {{ nodeProps.data.weight }}</span>
              </div>
              <strong class="node-title" data-testid="graph-node-title">{{ nodeProps.data.title }}</strong>
              <div class="node-meta">
                <template v-if="nodeProps.data.kind === 'chapter'">
                  <span data-testid="chapter-mastery">P {{ Math.round(nodeProps.data.mastery * 100) }}%</span>
                  <span>{{ nodeProps.data.nodeCount }} 节点</span>
                  <span v-if="nodeProps.data.crossHardIn + nodeProps.data.crossHardOut > 0" data-testid="chapter-cross-hard">
                    跨章硬依赖 {{ nodeProps.data.crossHardIn + nodeProps.data.crossHardOut }} 条
                  </span>
                </template>
                <template v-else>
                  <span data-testid="node-mastery">掌握 {{ Math.round(nodeProps.data.mastery * 100) }}%</span>
                  <span>{{ nodeProps.data.minutes }} 分钟</span>
                </template>
              </div>
              <Handle type="source" :position="Position.Right" class="graph-handle" />
            </div>
          </template>
        </VueFlow>
      </div>

      <EdgeEditor
        v-if="level === 'node'"
        :mode="editorMode"
        :edge="selectedEdge"
        :nodes="graph.nodes"
        :draft="draftSummary"
        :busy="editorBusy"
        :cycle-error="cycleError"
        :conflict-message="conflictMessage"
        @action="handleEdgeAction"
        @preview-add="handlePreviewAdd"
        @confirm-draft="confirmDraft"
        @cancel-draft="cancelDraft"
        @close="closeEditor"
      />

      <section v-if="level === 'chapter' && visibleChapters.length === 0" class="empty" data-testid="graph-empty">
        暂无章节数据。
      </section>
      <section v-if="level === 'node' && visibleNodes.length === 0" class="empty" data-testid="graph-empty">
        暂无知识点数据。
      </section>

      <section v-if="level === 'node' && focusedChapterId !== null" class="focus-bar">
        <span>当前下钻章节：{{ chapterTitle(focusedChapterId) }}</span>
        <button type="button" data-testid="clear-focus" @click="clearFocus">查看全部节点</button>
      </section>

      <section v-if="level === 'node' && selectedNode !== null" class="selection-panel" data-testid="graph-selection">
        <header>
          <strong>{{ selectedNode.title }}</strong>
          <button type="button" data-testid="clear-selection" @click="clearSelection">取消选中</button>
        </header>
        <p data-testid="highlight-upstream">
          上游先修链（{{ highlight.upstream.length }}）：{{ highlight.upstream.map(nodeTitle).join('、') || '无' }}
        </p>
        <p data-testid="highlight-downstream">
          下游直接解锁（{{ highlight.downstream.length }}）：{{ highlight.downstream.map(nodeTitle).join('、') || '无' }}
        </p>
      </section>

      <section v-if="level === 'chapter' && selectedChapter !== null" class="selection-panel" data-testid="chapter-detail">
        <header>
          <strong>{{ selectedChapter.title }}</strong>
          <button type="button" data-testid="drill-down" @click="drillDown">下钻到节级</button>
        </header>
        <p data-testid="chapter-weight">章权重 W_C：{{ Math.round(selectedChapter.weight * 100) / 100 }}</p>
        <p data-testid="chapter-weight-mastery">
          章掌握度 P_C：{{ Math.round(selectedChapter.mastery * 100) }}%
        </p>
        <p>包含节点：{{ selectedChapter.nodeCount }} 个</p>
      </section>
    </template>
  </section>
</template>

<style scoped>
.graph-page {
  font-family:
    system-ui,
    -apple-system,
    'PingFang SC',
    'Microsoft YaHei',
    sans-serif;
}
.graph-header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 12px;
  align-items: flex-start;
  margin-bottom: 10px;
}
.graph-header h1 {
  margin: 0 0 4px;
}
.lead {
  margin: 0;
  color: #475467;
  font-size: 14px;
}
.level-switch {
  display: flex;
  gap: 6px;
}
.level-switch button {
  border: 1px solid #d0d5dd;
  background: #fff;
  color: #344054;
  border-radius: 8px;
  padding: 7px 12px;
  cursor: pointer;
}
.level-switch button.active {
  border-color: #2563eb;
  background: #eff6ff;
  color: #1d4ed8;
  font-weight: 600;
}
.error {
  color: #b42318;
  background: #fef3f2;
  border: 1px solid #fecdca;
  border-radius: 8px;
  padding: 8px 12px;
}
.replan-banner {
  margin-bottom: 10px;
  border: 1px solid #abefc6;
  background: #ecfdf3;
  color: #067647;
  border-radius: 8px;
  padding: 8px 12px;
  font-size: 13px;
}
.level-switch button.add-edge-trigger {
  border-color: #2563eb;
  color: #1d4ed8;
}
.graph-flow :deep(.vue-flow__edge-interaction) {
  cursor: pointer;
  pointer-events: stroke;
}
.graph-canvas-wrapper {
  width: 100%;
  height: 540px;
  border: 1px solid #e4e7ec;
  border-radius: 12px;
  overflow: hidden;
  background: #f9fafb;
}
.graph-flow {
  width: 100%;
  height: 100%;
}
.graph-node-card {
  box-sizing: border-box;
  pointer-events: auto;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px 10px;
  border-radius: 10px;
  border-style: solid;
  border-color: #667085;
  background: #fff;
  color: #101828;
  text-align: left;
  cursor: pointer;
  transition:
    opacity 0.15s ease,
    box-shadow 0.15s ease;
}
.graph-node-card.mastery-red {
  background: #fef3f2;
}
.graph-node-card.mastery-yellow {
  background: #fffaeb;
}
.graph-node-card.mastery-green {
  background: #ecfdf3;
}
.graph-node-card.selected {
  box-shadow: 0 0 0 2px #2563eb;
}
.graph-node-card.highlighted:not(.selected) {
  box-shadow: 0 0 0 1px #60a5fa;
}
.graph-node-card.dimmed {
  opacity: 0.25;
}
.node-top {
  flex-shrink: 0;
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 11px;
  color: #475467;
}
.order-badge,
.weight-badge {
  border-radius: 999px;
  padding: 1px 6px;
  background: #f2f4f7;
}
.node-title {
  flex-shrink: 0;
  min-height: 17px;
  font-size: 13px;
  line-height: 1.25;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.node-meta {
  flex-shrink: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 4px 8px;
  font-size: 11px;
  color: #475467;
}
.graph-handle {
  width: 4px;
  height: 4px;
  min-width: 4px;
  min-height: 4px;
  opacity: 0;
  pointer-events: none;
  border: none;
  background: transparent;
}
.selection-panel,
.focus-bar {
  margin-top: 10px;
  border: 1px solid #e4e7ec;
  border-radius: 10px;
  padding: 10px 12px;
  background: #fff;
  font-size: 13px;
}
.selection-panel header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}
.selection-panel p {
  margin: 4px 0;
  color: #344054;
}
.focus-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.empty {
  margin-top: 10px;
  color: #667085;
  font-size: 13px;
}
</style>
