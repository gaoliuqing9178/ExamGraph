<script setup lang="ts">
/**
 * WEB-13 图表画布组件（§6.5、§3.5、§5.10、§8.3、§11.2、D9）。
 *
 * - 普通图形按 `spec.layout.nodes` 绝对定位 HTML 节点 + 底层 SVG 连线，支持拖拽平移、滚轮缩放、`fit`；
 * - 悬浮/聚焦显示 `node.detail`，点击节点高亮相邻边；
 * - `compare` 按 `groups` 渲染为多列对比表（`edges = []`）；
 * - `degraded` 渲染为分步列表 + 对比表并显示诚实降级说明；
 * - 右上角支持导出 SVG、导出 ≥ 2x PNG、以及 L2「换一张」（单节点最多 3 张）；
 * - 图下诚实标注「已校验 N/M 个标签可对应原文」（`total = 0` 显示「锚定不适用」），附「查看依据」。
 */
import type { DiagramNode, DiagramSpec, Evidence } from '@examgraph/schema';
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';

import {
  buildDiagramCanvasGeometry,
  formatHonestAttribution,
  rasterizeSvgToPng,
  serializeDiagramSvg,
  triggerBrowserDownload,
  wrapText,
} from '../../lib/diagram-svg.js';

const MAX_VARIANTS = 3;
const MIN_SCALE = 0.25;
const MAX_SCALE = 3;

const props = withDefaults(
  defineProps<{
    courseId: string;
    nodeId: string;
    spec: DiagramSpec | null;
    status: 'loading' | 'ready' | 'pending' | 'missing' | 'error';
    seq?: number;
    anchorHits?: number | null;
    anchorTotal?: number | null;
    variantBusy?: boolean;
    variantError?: string;
    variantsEnabled?: boolean;
    fetchSvg?: (() => Promise<string>) | null;
  }>(),
  {
    seq: 0,
    anchorHits: null,
    anchorTotal: null,
    variantBusy: false,
    variantError: '',
    variantsEnabled: true,
    fetchSvg: null,
  },
);

const emit = defineEmits<{
  openEvidence: [ev: Evidence];
  requestVariant: [];
  requestGenerate: [];
  retry: [];
}>();

const viewportEl = ref<HTMLElement | null>(null);
const panX = ref(0);
const panY = ref(0);
const scale = ref(1);
const isDragging = ref(false);
let dragStartX = 0;
let dragStartY = 0;
let dragOriginX = 0;
let dragOriginY = 0;

const hoveredNodeId = ref<string | null>(null);
const selectedNodeId = ref<string | null>(null);
const exportError = ref('');
const exportStatus = ref('');
const exporting = ref(false);

const isCompare = computed(() => props.spec?.kind === 'compare');
const isDegraded = computed(() => props.spec?.status === 'degraded');
const hasLayout = computed(() => {
  const spec = props.spec;
  if (spec === null || spec.kind === 'compare' || spec.layout === undefined) return false;
  return spec.nodes.every((n) => spec.layout!.nodes[n.id] !== undefined);
});

const geometry = computed(() => {
  if (props.spec === null || !hasLayout.value) return null;
  return buildDiagramCanvasGeometry(props.spec);
});

const attributionText = computed(() => {
  if (props.spec === null) return '';
  return formatHonestAttribution(props.spec, {
    hits: props.anchorHits,
    total: props.anchorTotal,
  });
});

const adjacentEdgeKeys = computed(() => {
  const set = new Set<string>();
  if (selectedNodeId.value === null || geometry.value === null) return set;
  for (const edge of geometry.value.edges) {
    if (edge.from === selectedNodeId.value || edge.to === selectedNodeId.value) {
      set.add(edge.key);
    }
  }
  return set;
});

const adjacentNodeIds = computed(() => {
  const set = new Set<string>();
  if (selectedNodeId.value === null || geometry.value === null) return set;
  set.add(selectedNodeId.value);
  for (const edge of geometry.value.edges) {
    if (edge.from === selectedNodeId.value || edge.to === selectedNodeId.value) {
      set.add(edge.from);
      set.add(edge.to);
    }
  }
  return set;
});

const hoveredNode = computed<DiagramNode | null>(() => {
  if (hoveredNodeId.value === null || props.spec === null) return null;
  return props.spec.nodes.find((n) => n.id === hoveredNodeId.value) ?? null;
});

const tooltipStyle = computed(() => {
  if (hoveredNode.value === null || props.spec?.layout === undefined) return {};
  const box = props.spec.layout.nodes[hoveredNode.value.id];
  if (box === undefined) return {};
  return {
    left: `${box.x}px`,
    top: `${box.y - (geometry.value?.minY ?? 0) + box.h + 8}px`,
  };
});

const compareColumns = computed(() => {
  const spec = props.spec;
  if (spec === null) return [];
  const declared =
    spec.groups !== undefined && spec.groups.length > 0
      ? spec.groups
      : [...new Set(spec.nodes.map((n) => n.group ?? '__default'))].map((id) => ({
          id,
          label: id === '__default' ? '内容' : id,
        }));
  return declared.map((col) => ({
    ...col,
    items: spec.nodes.filter((n) => (n.group ?? declared[0]?.id) === col.id),
  }));
});

const compareRowCount = computed(() =>
  Math.max(0, ...compareColumns.value.map((col) => col.items.length)),
);

const degradedSteps = computed(() => {
  const spec = props.spec;
  if (spec === null) return [];
  const stepCol = compareColumns.value.find((c) => c.id === 'step') ?? compareColumns.value[0];
  return stepCol?.items ?? spec.nodes;
});

const variantCount = computed(() => Math.min(MAX_VARIANTS, (props.seq ?? 0) + 1));
const canRequestVariant = computed(
  () => props.variantsEnabled && variantCount.value < MAX_VARIANTS && !props.variantBusy,
);

function nodeBox(id: string) {
  return props.spec?.layout?.nodes[id] ?? { x: 0, y: 0, w: 120, h: 48 };
}

function nodeLines(node: DiagramNode): string[] {
  const box = nodeBox(node.id);
  return wrapText(node.label, node.shape === 'diamond' ? box.w * 0.56 : box.w - 18);
}

function fitToViewport(): void {
  const vp = viewportEl.value;
  const geom = geometry.value;
  if (vp === null || geom === null) {
    panX.value = 0;
    panY.value = 0;
    scale.value = 1;
    return;
  }
  const vpW = vp.clientWidth > 0 ? vp.clientWidth - 24 : 760;
  const vpH = vp.clientHeight > 0 ? vp.clientHeight - 24 : 400;
  const sx = vpW / Math.max(1, geom.width);
  const sy = vpH / Math.max(1, geom.height);
  const nextScale = Math.min(1, Math.max(MIN_SCALE, Math.min(sx, sy)));
  scale.value = Number(nextScale.toFixed(3));
  panX.value = Math.max(0, Math.round((vpW - geom.width * nextScale) / 2));
  panY.value = Math.max(0, Math.round((vpH - geom.height * nextScale) / 2));
}

function zoomBy(factor: number): void {
  scale.value = Number(Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale.value * factor)).toFixed(3));
}

function handleWheel(event: WheelEvent): void {
  if (!hasLayout.value) return;
  event.preventDefault();
  const factor = event.deltaY < 0 ? 1.12 : 0.89;
  zoomBy(factor);
}

function handlePointerDown(event: PointerEvent): void {
  if (!hasLayout.value) return;
  const target = event.target as HTMLElement | null;
  if (target?.closest('.diagram-node') !== null) return;
  isDragging.value = true;
  dragStartX = event.clientX;
  dragStartY = event.clientY;
  dragOriginX = panX.value;
  dragOriginY = panY.value;
  (event.currentTarget as HTMLElement | null)?.setPointerCapture?.(event.pointerId);
}

function handlePointerMove(event: PointerEvent): void {
  if (!isDragging.value) return;
  panX.value = Math.round(dragOriginX + (event.clientX - dragStartX));
  panY.value = Math.round(dragOriginY + (event.clientY - dragStartY));
}

function handlePointerUp(): void {
  isDragging.value = false;
}

function handleNodeClick(id: string): void {
  selectedNodeId.value = selectedNodeId.value === id ? null : id;
}

function handleOpenEvidence(): void {
  const first = props.spec?.evidence[0];
  if (first !== undefined) emit('openEvidence', first);
}

async function resolveSvgString(): Promise<string> {
  if (props.spec === null) throw new Error('DIAGRAM_EMPTY');
  if (props.fetchSvg !== null) {
    try {
      const remote = await props.fetchSvg();
      if (remote.includes('<svg')) return remote;
    } catch {
      // 回退为浏览器端直接按已验 layout 序列化独立 SVG
    }
  }
  return serializeDiagramSvg(props.spec, {
    hits: props.anchorHits,
    total: props.anchorTotal,
  });
}

async function handleExportSvg(): Promise<void> {
  if (props.spec === null || exporting.value) return;
  exportError.value = '';
  exportStatus.value = '';
  exporting.value = true;
  try {
    const svgText = await resolveSvgString();
    const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    triggerBrowserDownload(blob, `${props.nodeId}-v${props.seq}.svg`);
    exportStatus.value = '已导出 SVG';
  } catch {
    exportError.value = 'SVG 导出失败，请稍后重试。';
  } finally {
    exporting.value = false;
  }
}

async function handleExportPng(): Promise<void> {
  if (props.spec === null || exporting.value) return;
  exportError.value = '';
  exportStatus.value = '';
  exporting.value = true;
  try {
    const svgText = await resolveSvgString();
    const { blob, width, height, scale: usedScale } = await rasterizeSvgToPng(svgText, 2);
    triggerBrowserDownload(blob, `${props.nodeId}-v${props.seq}-${usedScale}x.png`);
    exportStatus.value = `已导出 PNG（${width}×${height}）`;
  } catch {
    exportError.value = 'PNG 导出失败，请稍后重试。';
  } finally {
    exporting.value = false;
  }
}

watch(
  () => [props.nodeId, props.spec?.title, props.seq, hasLayout.value] as const,
  async () => {
    selectedNodeId.value = null;
    hoveredNodeId.value = null;
    exportError.value = '';
    exportStatus.value = '';
    if (hasLayout.value) {
      await nextTick();
      fitToViewport();
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  isDragging.value = false;
});
</script>

<template>
  <section class="diagram-view" data-testid="diagram-panel">
    <!-- 加载 / 生成中状态（AC3） -->
    <div
      v-if="status === 'loading' || status === 'pending'"
      class="diagram-state loading-state"
      role="status"
      aria-live="polite"
      data-testid="diagram-loading"
    >
      <div class="spinner" aria-hidden="true" />
      <div>
        <p class="state-title">正在为你生成图解…</p>
        <p class="state-sub">完成后将在此处自动替换，你也可以先阅读讲义或查看原页。</p>
      </div>
    </div>

    <!-- 错误状态 -->
    <div
      v-else-if="status === 'error'"
      class="diagram-state error-state"
      role="alert"
      data-testid="diagram-error"
    >
      <p><strong>图表加载失败</strong>（可能触发限流或网络异常）。</p>
      <button type="button" class="tool-btn" data-testid="diagram-retry" @click="emit('retry')">
        重试加载图表
      </button>
    </div>

    <!-- 尚未生成 -->
    <div
      v-else-if="status === 'missing' || spec === null"
      class="diagram-state missing-state"
      data-testid="diagram-placeholder"
    >
      <p class="state-title">当前节点暂无图表</p>
      <p class="state-sub">可按需为该知识点生成结构图解，或继续阅读讲义与原页。</p>
      <button
        type="button"
        class="tool-btn primary"
        data-testid="diagram-generate"
        @click="emit('requestGenerate')"
      >
        按需生成图解
      </button>
    </div>

    <!-- 就绪态（正常图 / compare 表 / degraded 降级态） -->
    <div v-else class="diagram-ready" :data-diagram-status="spec.status" :data-diagram-kind="spec.kind">
      <header class="diagram-header">
        <div class="title-block">
          <div class="title-row">
            <h3>{{ spec.title }}</h3>
            <span class="kind-badge">{{ spec.kind }}</span>
            <span v-if="isDegraded" class="status-badge degraded" data-testid="diagram-degraded-badge">
              精简降级版
            </span>
            <span v-else class="status-badge verified">已校验</span>
          </div>
          <p class="caption">{{ spec.caption }}</p>
        </div>

        <div class="toolbar" role="toolbar" aria-label="图表操作">
          <template v-if="!isCompare && hasLayout">
            <button type="button" class="tool-btn" title="缩小" @click="zoomBy(0.85)">−</button>
            <span class="zoom-readout" data-testid="diagram-zoom">{{ Math.round(scale * 100) }}%</span>
            <button type="button" class="tool-btn" title="放大" @click="zoomBy(1.18)">＋</button>
            <button type="button" class="tool-btn" data-testid="diagram-fit" @click="fitToViewport">
              适配
            </button>
          </template>
          <button
            type="button"
            class="tool-btn"
            :disabled="exporting"
            data-testid="diagram-export-svg"
            @click="handleExportSvg"
          >
            导出 SVG
          </button>
          <button
            type="button"
            class="tool-btn"
            :disabled="exporting"
            data-testid="diagram-export-png"
            @click="handleExportPng"
          >
            导出 PNG
          </button>
          <button
            v-if="variantsEnabled"
            type="button"
            class="tool-btn"
            :disabled="!canRequestVariant"
            data-testid="diagram-variant-btn"
            :title="variantCount >= MAX_VARIANTS ? '已达单节点 3 张上限' : '生成新视角变体'"
            @click="emit('requestVariant')"
          >
            {{ variantBusy ? '生成中…' : `换一张（${variantCount}/${MAX_VARIANTS}）` }}
          </button>
        </div>
      </header>

      <p v-if="exportError" class="inline-alert" role="alert">{{ exportError }}</p>
      <p v-else-if="exportStatus" class="inline-note" data-testid="diagram-export-status">{{ exportStatus }}</p>
      <p v-if="variantError" class="inline-alert" role="alert" data-testid="diagram-variant-error">
        {{ variantError }}
      </p>

      <!-- 降级态（AC2 / D9-6）：诚实说明 + 分步列表 + 两列对比表 -->
      <template v-if="isDegraded">
        <div class="degraded-banner" role="note" data-testid="diagram-degraded-banner">
          <strong>这张图的部分内容未能在原文中找到依据，已退化为文字版。</strong>
          <span>{{ spec.caption }}</span>
        </div>

        <ol class="degraded-steps" data-testid="diagram-step-list">
          <li v-for="(step, idx) in degradedSteps" :key="step.id">
            <span class="step-num">{{ idx + 1 }}</span>
            <div>
              <strong>{{ step.label }}</strong>
              <p v-if="step.detail" class="step-detail">{{ step.detail }}</p>
            </div>
          </li>
        </ol>

        <div class="compare-wrap">
          <table class="compare-table degraded-table" data-testid="diagram-compare-table">
            <thead>
              <tr>
                <th v-for="col in compareColumns" :key="col.id">{{ col.label }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="rIdx in compareRowCount" :key="rIdx">
                <td v-for="col in compareColumns" :key="col.id">
                  <template v-if="col.items[rIdx - 1]">
                    <div class="cell-label">{{ col.items[rIdx - 1]!.label }}</div>
                    <div v-if="col.items[rIdx - 1]!.detail" class="cell-detail">
                      {{ col.items[rIdx - 1]!.detail }}
                    </div>
                  </template>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>

      <!-- 正常 compare 对比表（AC1：按 group 分列、edges=[]） -->
      <template v-else-if="isCompare">
        <div class="compare-wrap">
          <table class="compare-table" data-testid="diagram-compare-table">
            <thead>
              <tr>
                <th v-for="col in compareColumns" :key="col.id">{{ col.label }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="rIdx in compareRowCount" :key="rIdx">
                <td v-for="col in compareColumns" :key="col.id">
                  <template v-if="col.items[rIdx - 1]">
                    <div class="cell-label">{{ col.items[rIdx - 1]!.label }}</div>
                    <div v-if="col.items[rIdx - 1]!.detail" class="cell-detail">
                      {{ col.items[rIdx - 1]!.detail }}
                    </div>
                  </template>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>

      <!-- 正常图形画布（AC1：按 spec.layout 绝对定位 + SVG 连线） -->
      <div
        v-else-if="geometry !== null"
        ref="viewportEl"
        class="diagram-viewport"
        :class="{ dragging: isDragging }"
        data-testid="diagram-viewport"
        @wheel="handleWheel"
        @pointerdown="handlePointerDown"
        @pointermove="handlePointerMove"
        @pointerup="handlePointerUp"
        @pointercancel="handlePointerUp"
      >
        <div
          class="diagram-stage"
          data-testid="diagram-stage"
          :style="{
            width: `${geometry.width}px`,
            height: `${geometry.height}px`,
            transform: `translate(${panX}px, ${panY}px) scale(${scale})`,
            transformOrigin: '0 0',
          }"
        >
          <!-- 底层 SVG 连线 -->
          <svg
            class="edge-layer"
            :width="geometry.width"
            :height="geometry.height"
            :viewBox="`0 ${geometry.minY} ${geometry.width} ${geometry.height}`"
            aria-hidden="true"
          >
            <defs>
              <marker id="dv-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#334155" />
              </marker>
              <marker id="dv-arrow-active" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#2563eb" />
              </marker>
              <marker id="dv-arrow-start" viewBox="0 0 10 10" refX="1" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                <path d="M 10 1 L 0 5 L 10 9 z" fill="#334155" />
              </marker>
              <marker id="dv-arrow-start-active" viewBox="0 0 10 10" refX="1" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                <path d="M 10 1 L 0 5 L 10 9 z" fill="#2563eb" />
              </marker>
            </defs>
            <path
              v-for="edge in geometry.edges"
              :key="edge.key"
              class="edge-path"
              :class="{
                highlighted: adjacentEdgeKeys.has(edge.key),
                dimmed: selectedNodeId !== null && !adjacentEdgeKeys.has(edge.key),
              }"
              :data-edge-from="edge.from"
              :data-edge-to="edge.to"
              :d="edge.pathD"
              fill="none"
              :stroke="adjacentEdgeKeys.has(edge.key) ? '#2563eb' : '#334155'"
              :stroke-width="adjacentEdgeKeys.has(edge.key) ? 2.4 : 1.5"
              :stroke-dasharray="edge.style === 'dashed' ? '6 4' : undefined"
              :marker-end="
                edge.arrow === 'normal' || edge.arrow === 'both'
                  ? adjacentEdgeKeys.has(edge.key)
                    ? 'url(#dv-arrow-active)'
                    : 'url(#dv-arrow)'
                  : undefined
              "
              :marker-start="
                edge.arrow === 'both'
                  ? adjacentEdgeKeys.has(edge.key)
                    ? 'url(#dv-arrow-start-active)'
                    : 'url(#dv-arrow-start)'
                  : undefined
              "
            />
          </svg>

          <!-- 绝对定位节点层（精确匹配 spec.layout.nodes 坐标） -->
          <div
            v-for="dNode in spec.nodes"
            :key="dNode.id"
            role="button"
            tabindex="0"
            class="diagram-node"
            :class="[
              `shape-${dNode.shape}`,
              {
                selected: selectedNodeId === dNode.id,
                dimmed: selectedNodeId !== null && !adjacentNodeIds.has(dNode.id),
              },
            ]"
            :data-node-id="dNode.id"
            :data-shape="dNode.shape"
            :style="{
              left: `${nodeBox(dNode.id).x}px`,
              top: `${nodeBox(dNode.id).y - geometry.minY}px`,
              width: `${nodeBox(dNode.id).w}px`,
              height: `${nodeBox(dNode.id).h}px`,
            }"
            @mouseenter="hoveredNodeId = dNode.id"
            @mouseleave="hoveredNodeId = hoveredNodeId === dNode.id ? null : hoveredNodeId"
            @focus="hoveredNodeId = dNode.id"
            @blur="hoveredNodeId = hoveredNodeId === dNode.id ? null : hoveredNodeId"
            @click.stop="handleNodeClick(dNode.id)"
            @keydown.enter.prevent="handleNodeClick(dNode.id)"
            @keydown.space.prevent="handleNodeClick(dNode.id)"
          >
            <svg
              v-if="dNode.shape === 'diamond'"
              class="diamond-bg"
              :viewBox="`0 0 ${nodeBox(dNode.id).w} ${nodeBox(dNode.id).h}`"
              aria-hidden="true"
            >
              <polygon
                :points="`${nodeBox(dNode.id).w / 2},0 ${nodeBox(dNode.id).w},${nodeBox(dNode.id).h / 2} ${nodeBox(dNode.id).w / 2},${nodeBox(dNode.id).h} 0,${nodeBox(dNode.id).h / 2}`"
                fill="#eff6ff"
                :stroke="selectedNodeId === dNode.id ? '#1d4ed8' : '#2563eb'"
                :stroke-width="selectedNodeId === dNode.id ? 2.4 : 1.6"
              />
            </svg>
            <span class="node-label">
              <span v-for="(line, i) in nodeLines(dNode)" :key="i" class="label-line">{{ line }}</span>
            </span>
          </div>

          <!-- 顶层 SVG 边标签药丸 -->
          <svg
            class="edge-label-layer"
            :width="geometry.width"
            :height="geometry.height"
            :viewBox="`0 ${geometry.minY} ${geometry.width} ${geometry.height}`"
            aria-hidden="true"
          >
            <template v-for="edge in geometry.edges" :key="`lbl-${edge.key}`">
              <g
                v-if="edge.label && edge.labelRect"
                :opacity="selectedNodeId !== null && !adjacentEdgeKeys.has(edge.key) ? 0.3 : 1"
              >
                <rect
                  :x="edge.labelRect.x"
                  :y="edge.labelRect.y"
                  :width="edge.labelRect.w"
                  :height="edge.labelRect.h"
                  rx="6"
                  fill="#ffffff"
                  :stroke="adjacentEdgeKeys.has(edge.key) ? '#2563eb' : '#cbd5e1'"
                  stroke-width="1"
                />
                <text
                  :x="edge.labelCx"
                  :y="edge.labelCy"
                  text-anchor="middle"
                  dominant-baseline="central"
                  font-size="11.5"
                  fill="#1e293b"
                >
                  {{ edge.label }}
                </text>
              </g>
            </template>
          </svg>

          <!-- 悬浮 detail 浮层 -->
          <div
            v-if="hoveredNode?.detail"
            class="node-tooltip"
            role="tooltip"
            data-testid="diagram-node-tooltip"
            :style="tooltipStyle"
          >
            <strong>{{ hoveredNode.label }}</strong>
            <p>{{ hoveredNode.detail }}</p>
          </div>
        </div>
      </div>

      <!-- 缺少 layout 兜底：诚实展示节点列表 -->
      <ul v-else class="fallback-list" data-testid="diagram-fallback-list">
        <li v-for="dNode in spec.nodes" :key="dNode.id">
          <strong>{{ dNode.label }}</strong>
          <span v-if="dNode.detail"> — {{ dNode.detail }}</span>
        </li>
      </ul>

      <!-- 图例（可选） -->
      <div v-if="spec.legend && spec.legend.length > 0" class="legend-row">
        <span v-for="item in spec.legend" :key="item.label" class="legend-item">
          <i class="legend-swatch" :style="{ backgroundColor: item.color }" />
          {{ item.label }}
        </span>
      </div>

      <!-- 诚实标注页脚（D9-4 / §6.5） -->
      <footer class="diagram-footer" data-testid="diagram-attribution">
        <span>{{ attributionText }}</span>
        <button
          v-if="spec.evidence.length > 0"
          type="button"
          class="evidence-link"
          data-testid="diagram-view-evidence"
          @click="handleOpenEvidence"
        >
          查看依据
        </button>
      </footer>
    </div>
  </section>
</template>

<style scoped>
.diagram-view {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.diagram-state {
  display: flex;
  align-items: center;
  gap: 12px;
  border: 1px dashed #cbd5e1;
  border-radius: 10px;
  padding: 20px;
  background: #f8fafc;
  color: #334155;
}
.diagram-state.error-state {
  flex-direction: column;
  align-items: flex-start;
  border-style: solid;
  border-color: #fecdca;
  background: #fef3f2;
  color: #b42318;
}
.diagram-state.missing-state {
  flex-direction: column;
  align-items: flex-start;
}
.state-title {
  margin: 0;
  font-weight: 600;
  color: #0f172a;
}
.state-sub {
  margin: 2px 0 0;
  font-size: 12.5px;
  color: #64748b;
}
.spinner {
  width: 22px;
  height: 22px;
  border: 3px solid #cbd5e1;
  border-top-color: #2563eb;
  border-radius: 999px;
  animation: dv-spin 0.8s linear infinite;
}
@keyframes dv-spin {
  to {
    transform: rotate(360deg);
  }
}
.diagram-ready {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.diagram-header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 10px;
}
.title-block {
  min-width: 200px;
  flex: 1;
}
.title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.title-row h3 {
  margin: 0;
  font-size: 16px;
  color: #0f172a;
}
.caption {
  margin: 4px 0 0;
  font-size: 13px;
  color: #475469;
}
.kind-badge,
.status-badge {
  border-radius: 999px;
  padding: 1px 8px;
  font-size: 11px;
  font-weight: 600;
}
.kind-badge {
  background: #e0e7ff;
  color: #3730a3;
}
.status-badge.verified {
  background: #ecfdf3;
  color: #027a48;
}
.status-badge.degraded {
  background: #fef3c7;
  color: #b45309;
}
.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.tool-btn {
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  background: #ffffff;
  color: #1e293b;
  padding: 4px 9px;
  font-size: 12px;
  cursor: pointer;
}
.tool-btn:hover:not(:disabled) {
  background: #f1f5f9;
}
.tool-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.tool-btn.primary {
  background: #2563eb;
  border-color: #2563eb;
  color: #fff;
}
.zoom-readout {
  font-size: 12px;
  color: #475569;
  min-width: 38px;
  text-align: center;
}
.inline-alert {
  margin: 0;
  font-size: 12.5px;
  color: #b42318;
}
.inline-note {
  margin: 0;
  font-size: 12.5px;
  color: #027a48;
}
.degraded-banner {
  display: flex;
  flex-direction: column;
  gap: 4px;
  border: 1px solid #f59e0b;
  background: #fffbeb;
  color: #92400e;
  border-radius: 8px;
  padding: 10px 12px;
  font-size: 13px;
}
.degraded-steps {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.degraded-steps li {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  padding: 8px 10px;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  background: #f8fafc;
}
.step-num {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 999px;
  background: #fef3c7;
  color: #92400e;
  font-weight: 700;
  font-size: 12px;
  flex-shrink: 0;
}
.step-detail {
  margin: 2px 0 0;
  font-size: 12.5px;
  color: #475569;
}
.compare-wrap {
  overflow-x: auto;
}
.compare-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}
.compare-table th,
.compare-table td {
  border: 1px solid #cbd5e1;
  padding: 8px 10px;
  text-align: left;
  vertical-align: top;
}
.compare-table th {
  background: #e0e7ff;
  color: #1e293b;
  font-weight: 700;
}
.degraded-table th {
  background: #fef3c7;
  color: #78350f;
}
.cell-label {
  font-weight: 600;
  color: #0f172a;
}
.cell-detail {
  margin-top: 2px;
  font-size: 12px;
  color: #475569;
}
.diagram-viewport {
  position: relative;
  height: clamp(280px, 44vh, 360px);
  border: 1px solid #cbd5e1;
  border-radius: 10px;
  background:
    radial-gradient(#e2e8f0 1px, transparent 1px) 0 0 / 20px 20px,
    #ffffff;
  overflow: hidden;
  cursor: grab;
  user-select: none;
}
.diagram-viewport.dragging {
  cursor: grabbing;
}
.diagram-stage {
  position: relative;
}
.edge-layer,
.edge-label-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.edge-path {
  transition: stroke 120ms ease, opacity 120ms ease;
}
.edge-path.dimmed {
  opacity: 0.22;
}
.diagram-node {
  position: absolute;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 4px 8px;
  text-align: center;
  cursor: pointer;
  transition: box-shadow 120ms ease, opacity 120ms ease;
  background: #f8fafc;
  border: 1.5px solid #334155;
  border-radius: 8px;
  color: #0f172a;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.3;
}
.diagram-node.shape-circle {
  background: #ecfdf5;
  border-color: #047857;
  border-radius: 999px;
  padding: 4px;
  font-size: 12px;
}
.diagram-node.shape-note {
  background: #fefce8;
  border-color: #ca8a04;
  border-radius: 4px;
}
.diagram-node.shape-diamond {
  background: transparent;
  border: none;
}
.diagram-node.selected {
  box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.3);
}
.diagram-node.shape-diamond.selected {
  box-shadow: none;
  filter: drop-shadow(0 0 4px rgba(37, 99, 235, 0.45));
}
.diagram-node.dimmed {
  opacity: 0.35;
}
.diamond-bg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
.node-label {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
}
.label-line {
  display: block;
}
.node-tooltip {
  position: absolute;
  z-index: 10;
  max-width: 260px;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  background: #0f172a;
  color: #f8fafc;
  padding: 8px 10px;
  font-size: 12px;
  pointer-events: none;
  box-shadow: 0 6px 16px rgba(15, 23, 42, 0.18);
}
.node-tooltip p {
  margin: 4px 0 0;
  color: #e2e8f0;
  line-height: 1.4;
}
.fallback-list {
  margin: 0;
  padding-left: 18px;
}
.legend-row {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  font-size: 12px;
  color: #334155;
}
.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.legend-swatch {
  width: 12px;
  height: 12px;
  border-radius: 3px;
  display: inline-block;
}
.diagram-footer {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding-top: 6px;
  border-top: 1px solid #e2e8f0;
  font-size: 12px;
  color: #64748b;
}
.evidence-link {
  border: none;
  background: transparent;
  color: #2563eb;
  font-size: 12px;
  font-weight: 600;
  padding: 0;
  cursor: pointer;
  text-decoration: underline;
}
</style>
