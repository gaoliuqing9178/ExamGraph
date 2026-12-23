<script setup lang="ts">
import type {
  CourseGraph,
  DocBlock,
  DocPage,
  Evidence,
  KnowledgeNode,
  Plan,
  UserStudyState,
} from '@examgraph/schema';
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue';

import { getApiClient, type DocumentPdfInfo } from '../api/client.js';
import {
  computeHighlightRects,
  mapVisibleToRenderedPage,
  normalizeRotation,
  resolveEvidenceViewMode,
  type PdfRotation,
} from '../lib/evidence.js';
import { paramsFromState } from '../lib/plan.js';
import { getOrCreateSubject } from '../settings.js';
import { useLearnStore } from '../stores/learn.js';

type DrawerTab = 'source' | 'exams' | 'explain';

interface PdfJsViewport {
  width: number;
  height: number;
}

interface PdfJsRenderTask {
  promise: Promise<void>;
  cancel(): void;
}

interface PdfJsPage {
  getViewport(params: { scale: number; rotation?: number }): PdfJsViewport;
  render(params: {
    canvas: HTMLCanvasElement;
    canvasContext: CanvasRenderingContext2D;
    viewport: PdfJsViewport;
    transform?: number[];
  }): PdfJsRenderTask;
}

interface PdfJsDoc {
  numPages: number;
  getPage(pageNumber: number): Promise<PdfJsPage>;
  destroy(): Promise<void>;
}

interface PdfJsLoadingTask {
  promise: Promise<PdfJsDoc>;
  destroy(): Promise<void>;
}

const props = defineProps<{
  open: boolean;
  courseId: string;
  node: KnowledgeNode | null;
  graph: CourseGraph | null;
  state: UserStudyState | null;
  plan: Plan | null;
  evidence: Evidence | null;
}>();

const emit = defineEmits<{
  close: [];
  selectEvidence: [ev: Evidence];
  stateUpdated: [state: UserStudyState];
  planUpdated: [plan: Plan];
}>();

const learnStore = useLearnStore();

const activeTab = ref<DrawerTab>('source');
const loadingPage = ref(false);
const pdfInfo = ref<DocumentPdfInfo | null>(null);
const docPage = ref<DocPage | null>(null);
const currentDocId = ref('');
const currentPage = ref(1);
const targetBlocks = ref<string[]>([]);
const pdfLoadFailed = ref(false);
const pdfRendering = ref(false);
const bitmapFallbackUrl = ref<string | null>(null);

const zoom = ref(1);
const rotation = ref<PdfRotation>(0);
const cssWidth = ref(0);
const cssHeight = ref(0);
const activeDpr = ref(1);
const flashingBlockId = ref<string | null>(null);

const tuneMinutes = ref('20');
const tuneWeight = ref('0');
const tuneP = ref('0.15');
const tuneBusy = ref(false);
const tuneError = ref('');
const replanMs = ref<number | null>(null);

const stageRef = ref<HTMLElement | null>(null);
const canvasRef = ref<HTMLCanvasElement | null>(null);

let activeLoadSeq = 0;
let activeRenderSeq = 0;
let loadedPdfUrl: string | null = null;
let loadedPdfDoc: PdfJsDoc | null = null;
let loadedLoadingTask: PdfJsLoadingTask | null = null;
let inFlightPdfUrl: string | null = null;
let inFlightPdfPromise: Promise<PdfJsDoc | null> | null = null;
let activeRenderTask: PdfJsRenderTask | null = null;
let lastRenderPromise: Promise<void> | null = null;
let isUnmounted = false;
let resizeObserver: ResizeObserver | null = null;
let flashTimer: ReturnType<typeof setTimeout> | null = null;
let resizeTimer: ReturnType<typeof setTimeout> | null = null;

const evidenceOptions = computed<Evidence[]>(() => {
  const list: Evidence[] = [];
  const seen = new Set<string>();
  const add = (ev: Evidence): void => {
    const key = `${ev.docId}:${ev.page}:${[...ev.blocks].sort().join(',')}`;
    if (seen.has(key)) return;
    seen.add(key);
    list.push(ev);
  };
  if (props.evidence !== null) add(props.evidence);
  for (const ev of props.node?.evidence ?? []) add(ev);
  return list;
});

const viewMode = computed(() =>
  resolveEvidenceViewMode({
    pdfInfo: pdfInfo.value,
    docPage: docPage.value,
    pdfLoadFailed: pdfLoadFailed.value,
  }),
);

const renderedPageNumber = computed(() => {
  if (pdfInfo.value === null) return null;
  if (pdfInfo.value.kind === 'pdf') {
    return currentPage.value >= 1 && currentPage.value <= pdfInfo.value.pages
      ? currentPage.value
      : null;
  }
  return mapVisibleToRenderedPage(pdfInfo.value.pageMap, currentPage.value);
});

const totalPages = computed(() => {
  if (pdfInfo.value !== null && pdfInfo.value.pages > 0) return pdfInfo.value.pages;
  const docMeta = props.graph?.docs.find((doc) => doc.docId === currentDocId.value);
  return docMeta?.pages ?? Math.max(1, currentPage.value);
});

const highlights = computed(() =>
  computeHighlightRects(
    docPage.value,
    targetBlocks.value,
    cssWidth.value,
    cssHeight.value,
    rotation.value,
  ),
);

const contentBlocks = computed<DocBlock[]>(() =>
  (docPage.value?.blocks ?? []).filter((block) => block.kind !== 'note'),
);

const noteBlocks = computed<DocBlock[]>(() =>
  (docPage.value?.blocks ?? []).filter((block) => block.kind === 'note'),
);

const modeLabel = computed(() => {
  switch (viewMode.value) {
    case 'bbox':
      return '精准框选';
    case 'ratio_mismatch':
      return '比例失配降级';
    case 'scanned':
      return '扫描无文本层';
    case 'no_pdf':
    default:
      return '仅原文块';
  }
});

const relatedExams = computed(() => {
  const graph = props.graph;
  const nodeId = props.node?.id;
  if (graph === null || nodeId === undefined) return [];
  return graph.exams
    .map((exam) => ({
      exam,
      allocation: exam.allocations.find((alloc) => alloc.nodeId === nodeId) ?? null,
    }))
    .filter((entry) => entry.allocation !== null);
});

const relatedScope = computed(() => {
  const graph = props.graph;
  const nodeId = props.node?.id;
  if (graph === null || nodeId === undefined) return [];
  return graph.scope
    .map((signal) => ({
      signal,
      match: signal.matches.find((item) => item.nodeId === nodeId) ?? null,
    }))
    .filter((entry) => entry.match !== null);
});

const relatedHomework = computed(() => {
  const graph = props.graph;
  const nodeId = props.node?.id;
  if (graph === null || nodeId === undefined) return [];
  return graph.homework.filter((item) => item.nodeIds.includes(nodeId));
});

const upstreamEdges = computed(() => {
  const graph = props.graph;
  const nodeId = props.node?.id;
  if (graph === null || nodeId === undefined) return [];
  return graph.edges.filter((edge) => edge.target === nodeId && edge.type !== 'related');
});

const downstreamEdges = computed(() => {
  const graph = props.graph;
  const nodeId = props.node?.id;
  if (graph === null || nodeId === undefined) return [];
  return graph.edges.filter((edge) => edge.source === nodeId && edge.type !== 'related');
});

const currentTask = computed(() => {
  const nodeId = props.node?.id;
  if (nodeId === undefined || props.plan === null) return null;
  return props.plan.tasks.find((task) => task.nodeId === nodeId) ?? null;
});

function nodeTitle(nodeId: string): string {
  return props.graph?.nodes.find((item) => item.id === nodeId)?.title ?? nodeId;
}

function absoluteUrl(path: string): string {
  if (/^https?:\/\//u.test(path)) return path;
  const baseUrl = getApiClient().baseUrl;
  const origin = baseUrl.replace(/\/api\/v1\/?$/u, '');
  return `${origin}${path.startsWith('/') ? path : `/${path}`}`;
}

function revokeBitmapUrl(): void {
  if (bitmapFallbackUrl.value !== null) {
    try {
      URL.revokeObjectURL(bitmapFallbackUrl.value);
    } catch {
      // 忽略测试环境无 URL.revokeObjectURL
    }
    bitmapFallbackUrl.value = null;
  }
}

function clearResizeTimer(): void {
  if (resizeTimer !== null) {
    clearTimeout(resizeTimer);
    resizeTimer = null;
  }
}

function disconnectResizeObserver(): void {
  clearResizeTimer();
  if (resizeObserver !== null) {
    resizeObserver.disconnect();
    resizeObserver = null;
  }
}

function cancelActiveRender(): void {
  activeRenderSeq += 1;
  clearResizeTimer();
  const task = activeRenderTask;
  activeRenderTask = null;
  if (task !== null) {
    try {
      task.cancel();
    } catch {
      // 忽略取消异常
    }
  }
  pdfRendering.value = false;
}

async function destroyPdfDoc(options: { bumpRenderSeq?: boolean } = {}): Promise<void> {
  if (options.bumpRenderSeq !== false) {
    activeRenderSeq += 1;
  }
  clearResizeTimer();
  const prevRenderTask = activeRenderTask;
  activeRenderTask = null;
  if (prevRenderTask !== null) {
    try {
      prevRenderTask.cancel();
    } catch {
      // 忽略取消异常
    }
  }
  const prevRenderPromise = lastRenderPromise;
  const prevDoc = loadedPdfDoc;
  loadedPdfDoc = null;
  loadedLoadingTask = null;
  loadedPdfUrl = null;
  inFlightPdfUrl = null;
  inFlightPdfPromise = null;
  cssWidth.value = 0;
  cssHeight.value = 0;
  pdfRendering.value = false;
  if (prevRenderPromise !== null) {
    await prevRenderPromise;
  }
  if (prevDoc !== null) {
    try {
      await prevDoc.destroy();
    } catch {
      // 忽略关闭异常
    }
  }
}

function syncTuningInputs(): void {
  const node = props.node;
  if (node === null) return;
  const edit = props.state?.edits.nodes[node.id];
  const nodeState = props.state?.nodeStates[node.id];
  const pFloor = props.state?.params.pFloor ?? 0.15;
  tuneMinutes.value = String(edit?.minutes ?? node.minutes);
  tuneWeight.value = String(edit?.weight ?? node.weight.value);
  tuneP.value = String(nodeState?.p ?? pFloor);
  tuneError.value = '';
}

async function loadBitmapFallback(docId: string, page: number): Promise<void> {
  revokeBitmapUrl();
  if (typeof URL.createObjectURL !== 'function' || typeof fetch !== 'function') return;
  try {
    const url = absoluteUrl(
      `/api/v1/courses/${encodeURIComponent(props.courseId)}/pages/${encodeURIComponent(docId)}/${page}.png`,
    );
    const token = getOrCreateSubject();
    const response = await fetch(url, {
      headers: token === '' ? {} : { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) return;
    const blob = await response.blob();
    bitmapFallbackUrl.value = URL.createObjectURL(blob);
  } catch {
    // 回退位图不可用时保持原文块展示
  }
}

function isPdfTerminationError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return (
    error.name === 'RenderingCancelledException' ||
    error.message.includes('Worker was terminated') ||
    error.message.includes('Transport destroyed')
  );
}

async function ensurePdfLoaded(url: string): Promise<PdfJsDoc | null> {
  if (isUnmounted) return null;
  if (loadedPdfDoc !== null && loadedPdfUrl === url) return loadedPdfDoc;
  if (inFlightPdfPromise !== null && inFlightPdfUrl === url) return inFlightPdfPromise;

  const previousDestroy = destroyPdfDoc({ bumpRenderSeq: false });
  loadedPdfUrl = url;
  inFlightPdfUrl = url;
  let loadPromise: Promise<PdfJsDoc | null> | null = null;
  loadPromise = (async (): Promise<PdfJsDoc | null> => {
    try {
      await previousDestroy;
      if (isUnmounted || loadedPdfUrl !== url) return null;
      if (typeof HTMLCanvasElement === 'undefined') return null;
      const pdfjs = await import('pdfjs-dist');
      const workerMod = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')) as {
        default: string;
      };
      if (isUnmounted || loadedPdfUrl !== url) return null;
      pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default;
      const task = pdfjs.getDocument({ url, verbosity: 0 }) as unknown as PdfJsLoadingTask;
      loadedLoadingTask = task;
      let doc: PdfJsDoc;
      try {
        doc = await task.promise;
      } catch (error) {
        if (loadedLoadingTask === task) {
          loadedLoadingTask = null;
          if (loadedPdfUrl === url) loadedPdfUrl = null;
        }
        if (isUnmounted || loadedPdfUrl !== url || isPdfTerminationError(error)) return null;
        throw error;
      }
      if (isUnmounted || loadedPdfUrl !== url) {
        if (loadedLoadingTask === task) loadedLoadingTask = null;
        try {
          await doc.destroy();
        } catch {
          // 忽略关闭异常
        }
        return null;
      }
      loadedPdfDoc = doc;
      return doc;
    } finally {
      if (inFlightPdfPromise === loadPromise) {
        inFlightPdfPromise = null;
        inFlightPdfUrl = null;
      }
    }
  })();
  inFlightPdfPromise = loadPromise;
  return loadPromise;
}

async function renderCurrentPdfPage(): Promise<void> {
  if (isUnmounted || !props.open || activeTab.value !== 'source') return;
  const info = pdfInfo.value;
  const targetPage = renderedPageNumber.value;
  if (info === null || info.pdfUrl === null || targetPage === null) return;
  if (info.pageMap.kind !== 'identity') return;

  activeRenderSeq += 1;
  const seq = activeRenderSeq;
  pdfRendering.value = true;
  try {
    await nextTick();
    if (seq !== activeRenderSeq || !props.open || isUnmounted) return;
    const canvas = canvasRef.value;
    const stage = stageRef.value;
    if (canvas === null || stage === null) return;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      ctx = null;
    }
    if (ctx === null) return;

    const doc = await ensurePdfLoaded(absoluteUrl(info.pdfUrl));
    if (seq !== activeRenderSeq || !props.open || isUnmounted || doc === null) return;
    pdfLoadFailed.value = false;

    const page = await doc.getPage(Math.min(targetPage, doc.numPages));
    if (seq !== activeRenderSeq || !props.open || isUnmounted) return;
    const unscaled = page.getViewport({ scale: 1, rotation: rotation.value });
    const stageWidth = stage.clientWidth > 0 ? Math.max(220, stage.clientWidth - 24) : 640;
    const fitScale = stageWidth / Math.max(1, unscaled.width);
    const viewport = page.getViewport({ scale: fitScale * zoom.value, rotation: rotation.value });
    const nextW = Math.max(1, Math.round(viewport.width));
    const nextH = Math.max(1, Math.round(viewport.height));
    const dpr = Math.min(3, Math.max(1, globalThis.devicePixelRatio || 1));

    if (activeRenderTask !== null) {
      const prevTask = activeRenderTask;
      activeRenderTask = null;
      try {
        prevTask.cancel();
      } catch {
        // 忽略取消异常
      }
      try {
        await prevTask.promise;
      } catch {
        // 忽略取消异常
      }
      if (seq !== activeRenderSeq || !props.open || isUnmounted) return;
    }

    cssWidth.value = nextW;
    cssHeight.value = nextH;
    activeDpr.value = dpr;
    canvas.width = Math.max(1, Math.round(nextW * dpr));
    canvas.height = Math.max(1, Math.round(nextH * dpr));
    canvas.style.width = `${nextW}px`;
    canvas.style.height = `${nextH}px`;

    const task = page.render({
      canvas,
      canvasContext: ctx,
      viewport,
      ...(dpr !== 1 ? { transform: [dpr, 0, 0, dpr, 0, 0] } : {}),
    });
    activeRenderTask = task;
    const tracked = task.promise.then(
      () => undefined,
      () => undefined,
    );
    lastRenderPromise = tracked;
    void tracked.finally(() => {
      if (lastRenderPromise === tracked) lastRenderPromise = null;
    });
    await task.promise;
    if (activeRenderTask === task) activeRenderTask = null;
  } catch (error) {
    if (isPdfTerminationError(error)) return;
    if (seq !== activeRenderSeq || !props.open || isUnmounted) return;
    pdfLoadFailed.value = true;
    cssWidth.value = 0;
    cssHeight.value = 0;
    if (info.hasBitmaps && targetPage !== null) {
      await loadBitmapFallback(currentDocId.value, targetPage);
    }
  } finally {
    if (seq === activeRenderSeq) pdfRendering.value = false;
  }
}

async function loadEvidenceSource(docId: string, page: number, blocks: readonly string[]): Promise<void> {
  if (!props.open || docId === '' || props.courseId === '') return;
  activeLoadSeq += 1;
  const seq = activeLoadSeq;
  loadingPage.value = true;
  pdfLoadFailed.value = false;
  currentDocId.value = docId;
  currentPage.value = Math.max(1, page);
  targetBlocks.value = [...blocks];
  revokeBitmapUrl();

  const client = getApiClient();
  const cachedPage = learnStore.getCachedDocPage(props.courseId, docId, currentPage.value);
  const cachedInfo = learnStore.getCachedPdfInfo(props.courseId, docId);

  const pagePromise =
    cachedPage !== null
      ? Promise.resolve(cachedPage)
      : client
          .getDocPage(props.courseId, docId, currentPage.value)
          .then((loaded) => {
            learnStore.cacheDocPage(props.courseId, docId, currentPage.value, loaded);
            return loaded;
          })
          .catch(() => null);

  const infoPromise =
    cachedInfo !== null
      ? Promise.resolve(cachedInfo)
      : client
          .getDocumentPdfInfo(props.courseId, docId)
          .then((loaded) => {
            learnStore.cachePdfInfo(props.courseId, docId, loaded);
            return loaded;
          })
          .catch(() => null);

  const [loadedPage, loadedInfo] = await Promise.all([pagePromise, infoPromise]);
  if (seq !== activeLoadSeq) return;
  docPage.value = loadedPage;
  pdfInfo.value = loadedInfo;
  loadingPage.value = false;

  if (loadedInfo !== null && loadedInfo.pdfUrl === null && loadedInfo.hasBitmaps) {
    await loadBitmapFallback(docId, currentPage.value);
  }
  await nextTick();
  await renderCurrentPdfPage();
}

function chooseEvidence(ev: Evidence): void {
  activeTab.value = 'source';
  emit('selectEvidence', ev);
  void loadEvidenceSource(ev.docId, ev.page, ev.blocks);
}

function changePage(delta: number): void {
  const next = Math.min(totalPages.value, Math.max(1, currentPage.value + delta));
  if (next === currentPage.value) return;
  const activeEv = props.evidence;
  const blocks = activeEv !== null && activeEv.docId === currentDocId.value && activeEv.page === next
    ? activeEv.blocks
    : [];
  void loadEvidenceSource(currentDocId.value, next, blocks);
}

function changeZoom(nextZoom: number): void {
  zoom.value = Math.min(2.5, Math.max(0.5, Number(nextZoom.toFixed(2))));
  void renderCurrentPdfPage();
}

function rotateClockwise(): void {
  rotation.value = normalizeRotation(rotation.value + 90);
  void renderCurrentPdfPage();
}

function flashBlock(blockId: string): void {
  flashingBlockId.value = blockId;
  if (flashTimer !== null) clearTimeout(flashTimer);
  flashTimer = setTimeout(() => {
    flashingBlockId.value = null;
    flashTimer = null;
  }, 2000);
}

async function applyTuning(): Promise<void> {
  const node = props.node;
  const state = props.state;
  if (node === null || state === null || tuneBusy.value) return;
  const minutes = Number(tuneMinutes.value);
  const weight = Number(tuneWeight.value);
  const p = Number(tuneP.value);
  if (!Number.isFinite(minutes) || minutes <= 0) {
    tuneError.value = '学习时长必须为大于 0 的数值';
    return;
  }
  if (!Number.isFinite(weight) || weight < 0 || weight > 100) {
    tuneError.value = '考点权重须在 0–100 之间';
    return;
  }
  if (!Number.isFinite(p) || p < 0 || p > 1) {
    tuneError.value = '掌握度 p 须在 0–1 之间';
    return;
  }

  tuneBusy.value = true;
  tuneError.value = '';
  const started = globalThis.performance?.now?.() ?? Date.now();
  try {
    const nextState: UserStudyState = {
      ...state,
      edits: {
        ...state.edits,
        nodes: {
          ...state.edits.nodes,
          [node.id]: { minutes, weight },
        },
      },
      nodeStates: {
        ...state.nodeStates,
        [node.id]: {
          p,
          source: 'manual',
          updatedAt: new Date().toISOString(),
        },
      },
    };
    const nextPlan = await getApiClient().createPlan(props.courseId, {
      state: nextState,
      params: paramsFromState(nextState),
    });
    const elapsed = Math.max(0, Math.round((globalThis.performance?.now?.() ?? Date.now()) - started));
    replanMs.value = elapsed;
    emit('stateUpdated', nextState);
    emit('planUpdated', nextPlan);
  } catch (error) {
    tuneError.value = error instanceof Error ? error.message : String(error);
  } finally {
    tuneBusy.value = false;
  }
}

function handleKeydown(event: KeyboardEvent): void {
  if (props.open && event.key === 'Escape') emit('close');
}

function observeStage(): void {
  disconnectResizeObserver();
  if (!props.open || isUnmounted || typeof ResizeObserver === 'undefined' || stageRef.value === null) return;
  resizeObserver = new ResizeObserver(() => {
    clearResizeTimer();
    resizeTimer = setTimeout(() => {
      resizeTimer = null;
      if (!props.open || isUnmounted) return;
      void renderCurrentPdfPage();
    }, 80);
  });
  resizeObserver.observe(stageRef.value);
}

watch(
  () => [props.open, props.evidence?.docId, props.evidence?.page, props.evidence?.blocks.join(',')],
  async ([isOpen]) => {
    if (!isOpen) {
      activeLoadSeq += 1;
      loadingPage.value = false;
      disconnectResizeObserver();
      cancelActiveRender();
      cssWidth.value = 0;
      cssHeight.value = 0;
      revokeBitmapUrl();
      return;
    }
    syncTuningInputs();
    replanMs.value = null;
    const ev = props.evidence ?? props.node?.evidence[0] ?? null;
    if (ev !== null) {
      await loadEvidenceSource(ev.docId, ev.page, ev.blocks);
    }
    await nextTick();
    if (!props.open || isUnmounted) return;
    observeStage();
  },
  { immediate: true },
);

watch(
  () => [props.node?.id, activeTab.value],
  async ([nextNodeId], [prevNodeId]) => {
    if (nextNodeId !== prevNodeId) syncTuningInputs();
    if (props.open && activeTab.value === 'source') {
      await nextTick();
      if (!props.open || isUnmounted) return;
      observeStage();
      await renderCurrentPdfPage();
    }
  },
);

watch(stageRef, () => {
  observeStage();
});

onMounted(() => {
  isUnmounted = false;
  window.addEventListener('keydown', handleKeydown);
  observeStage();
});

onBeforeUnmount(() => {
  isUnmounted = true;
  window.removeEventListener('keydown', handleKeydown);
  disconnectResizeObserver();
  if (flashTimer !== null) {
    clearTimeout(flashTimer);
    flashTimer = null;
  }
  void destroyPdfDoc();
  revokeBitmapUrl();
});
</script>

<template>
  <div
    v-if="open"
    class="drawer-backdrop"
    data-testid="evidence-backdrop"
    @click.self="emit('close')"
  >
    <aside
      class="evidence-drawer"
      role="dialog"
      aria-modal="true"
      aria-label="证据抽屉"
      data-testid="evidence-drawer"
    >
      <header class="drawer-header">
        <div>
          <h2>证据抽屉</h2>
          <p class="drawer-subtitle">
            {{ node?.title ?? '未选择节点' }}
            <span
              class="mode-chip"
              :data-mode="viewMode"
              data-testid="evidence-mode"
            >
              {{ modeLabel }}
            </span>
          </p>
        </div>
        <button
          type="button"
          class="close-btn"
          aria-label="关闭证据抽屉"
          data-testid="evidence-close"
          @click="emit('close')"
        >
          关闭
        </button>
      </header>

      <div class="drawer-tabs" role="tablist" aria-label="证据视图">
        <button
          type="button"
          role="tab"
          :aria-selected="activeTab === 'source'"
          class="drawer-tab"
          :class="{ active: activeTab === 'source' }"
          data-testid="evidence-tab-source"
          @click="activeTab = 'source'"
        >
          课件原页
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="activeTab === 'exams'"
          class="drawer-tab"
          :class="{ active: activeTab === 'exams' }"
          data-testid="evidence-tab-exams"
          @click="activeTab = 'exams'"
        >
          关联真题与考情（{{ relatedExams.length }}）
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="activeTab === 'explain'"
          class="drawer-tab"
          :class="{ active: activeTab === 'explain' }"
          data-testid="evidence-tab-explain"
          @click="activeTab = 'explain'"
        >
          因果解释与调参
        </button>
      </div>

      <div class="drawer-body">
        <section v-if="activeTab === 'source'" class="source-tab">
          <div v-if="evidenceOptions.length > 1" class="evidence-pills">
            <button
              v-for="(ev, idx) in evidenceOptions"
              :key="`${ev.docId}-${ev.page}-${idx}`"
              type="button"
              class="pill-btn"
              :class="{ active: ev.docId === currentDocId && ev.page === currentPage }"
              :data-testid="`evidence-ref-${idx}`"
              @click="chooseEvidence(ev)"
            >
              第 {{ ev.page }} 页（{{ ev.blocks.length }} 块）
            </button>
          </div>

          <div class="toolbar">
            <button
              type="button"
              class="tool-btn"
              :disabled="currentPage <= 1"
              data-testid="evidence-page-prev"
              @click="changePage(-1)"
            >
              上一页
            </button>
            <span class="page-indicator" data-testid="evidence-page-indicator">
              第 {{ currentPage }} / {{ totalPages }} 页
            </span>
            <button
              type="button"
              class="tool-btn"
              :disabled="currentPage >= totalPages"
              data-testid="evidence-page-next"
              @click="changePage(1)"
            >
              下一页
            </button>
            <span class="spacer" />
            <button
              type="button"
              class="tool-btn"
              data-testid="evidence-zoom-out"
              @click="changeZoom(zoom - 0.25)"
            >
              -
            </button>
            <span class="zoom-label">{{ Math.round(zoom * 100) }}%</span>
            <button
              type="button"
              class="tool-btn"
              data-testid="evidence-zoom-in"
              @click="changeZoom(zoom + 0.25)"
            >
              +
            </button>
            <button
              type="button"
              class="tool-btn"
              data-testid="evidence-rotate"
              @click="rotateClockwise"
            >
              旋转 {{ rotation }}°
            </button>
          </div>

          <p v-if="loadingPage" class="notice">正在加载原页布局与 PDF…</p>

          <p v-else-if="viewMode === 'ratio_mismatch'" class="notice warn" data-testid="evidence-notice-mismatch">
            页面长宽比失配超过 1%，已禁用框选高亮，请对照右侧块文本列表定位（点击列表项可闪烁高亮）。
          </p>
          <p v-else-if="viewMode === 'scanned'" class="notice warn" data-testid="evidence-notice-scanned">
            该页无文本层，已为你定位到整页。
          </p>
          <p v-else-if="viewMode === 'no_pdf'" class="notice warn" data-testid="evidence-notice-nopdf">
            {{
              pdfInfo?.pageMap.kind === 'unknown' && pdfInfo.pageMap.pdfPages > 0
                ? `${pdfInfo.pageMap.reason}，已禁用页码定位，仅展示原文块。`
                : '暂无可用渲染 PDF，仅展示原文块列表。'
            }}
          </p>

          <div class="source-grid">
            <div ref="stageRef" class="pdf-stage" data-testid="evidence-pdf-stage">
              <div
                v-if="viewMode !== 'no_pdf'"
                class="viewport-box"
                :style="{
                  width: cssWidth > 0 ? `${cssWidth}px` : '100%',
                  height: cssHeight > 0 ? `${cssHeight}px` : 'auto',
                }"
                data-testid="evidence-viewport-box"
                :data-css-width="cssWidth"
                :data-css-height="cssHeight"
                :data-dpr="activeDpr"
                :data-rotation="rotation"
              >
                <canvas ref="canvasRef" class="pdf-canvas" data-testid="evidence-canvas" />
                <svg
                  v-if="viewMode === 'bbox' && cssWidth > 0 && cssHeight > 0"
                  class="bbox-overlay"
                  :width="cssWidth"
                  :height="cssHeight"
                  :viewBox="`0 0 ${cssWidth} ${cssHeight}`"
                  data-testid="evidence-overlay"
                >
                  <rect
                    v-for="rect in highlights.rects"
                    :key="rect.blockId"
                    :x="rect.x"
                    :y="rect.y"
                    :width="rect.width"
                    :height="rect.height"
                    rx="3"
                    class="bbox-rect"
                    data-testid="evidence-bbox"
                    :data-block-id="rect.blockId"
                    :data-page="currentPage"
                  />
                </svg>
              </div>
              <img
                v-else-if="bitmapFallbackUrl !== null"
                :src="bitmapFallbackUrl"
                :alt="`第 ${currentPage} 页位图`"
                class="bitmap-fallback"
                data-testid="evidence-bitmap-fallback"
              />
              <p v-if="pdfRendering" class="muted">正在渲染 PDF 页面…</p>
            </div>

            <div class="side-blocks">
              <section data-testid="evidence-blocks">
                <h3>原文块（第 {{ currentPage }} 页）</h3>
                <p v-if="contentBlocks.length === 0" class="muted">当前页没有可展示的正文块。</p>
                <ul v-else class="block-list">
                  <li
                    v-for="block in contentBlocks"
                    :key="block.id"
                    class="block-item"
                    :class="{
                      highlighted: targetBlocks.includes(block.id),
                      flashing: flashingBlockId === block.id,
                    }"
                    :data-block-id="block.id"
                    :data-flashing="flashingBlockId === block.id ? 'true' : 'false'"
                    @click="flashBlock(block.id)"
                  >
                    <span class="block-meta">{{ block.id }} · {{ block.kind }}</span>
                    <p>{{ block.text || block.caption || '（无文本内容）' }}</p>
                  </li>
                </ul>
              </section>

              <section v-if="noteBlocks.length > 0" class="notes-box" data-testid="evidence-notes">
                <h3>演讲者备注（第 {{ currentPage }} 页，无定位框）</h3>
                <p v-for="note in noteBlocks" :key="note.id" class="note-item">
                  <span class="block-meta">{{ note.id }} · 第 {{ currentPage }} 页</span>
                  {{ note.text }}
                </p>
              </section>
            </div>
          </div>
        </section>

        <section v-else-if="activeTab === 'exams'" class="exams-tab" data-testid="evidence-exams-tab">
          <h3>关联真题</h3>
          <p v-if="relatedExams.length === 0" class="muted">当前节点暂无关联真题记录。</p>
          <ul v-else class="exam-list">
            <li v-for="entry in relatedExams" :key="entry.exam.id" class="exam-card">
              <div class="exam-head">
                <strong>{{ entry.exam.year ?? '模拟' }} · {{ entry.exam.questionNo || entry.exam.id }}</strong>
                <span>{{ entry.exam.totalScore }} 分</span>
                <span class="share-chip">分摊 {{ Math.round((entry.allocation?.share ?? 0) * 100) }}%</span>
              </div>
              <p>{{ entry.exam.text }}</p>
            </li>
          </ul>

          <h3>范围与作业信号</h3>
          <p v-if="relatedScope.length === 0 && relatedHomework.length === 0" class="muted">
            暂无范围或作业提及。
          </p>
          <ul v-if="relatedScope.length > 0" class="signal-list">
            <li v-for="item in relatedScope" :key="item.signal.id">
              [范围 · {{ item.match?.emphasis === 'key' ? '重点' : '纳入' }}] {{ item.signal.rawText }}
            </li>
          </ul>
          <ul v-if="relatedHomework.length > 0" class="signal-list">
            <li v-for="hw in relatedHomework" :key="hw.id">
              [作业] {{ hw.text }}
            </li>
          </ul>
        </section>

        <section v-else class="explain-tab" data-testid="evidence-explain-tab">
          <div class="explain-card">
            <h3>因果解释</h3>
            <p v-if="currentTask !== null">
              当前任务预期提分 <strong>+{{ currentTask.gain.toFixed(1) }}</strong> 分，
              安排时长 <strong>{{ currentTask.minutes }}</strong> 分钟，
              置信度 <strong>{{ Math.round(currentTask.explain.confidence * 100) }}%</strong>。
            </p>
            <p v-else class="muted">当前节点暂未排入主线任务。</p>
            <div class="dep-grid">
              <div>
                <h4>上游先修（{{ upstreamEdges.length }}）</h4>
                <p v-if="upstreamEdges.length === 0" class="muted">无</p>
                <ul v-else>
                  <li v-for="edge in upstreamEdges" :key="edge.id">
                    {{ nodeTitle(edge.source) }}（{{ edge.type }}）
                  </li>
                </ul>
              </div>
              <div>
                <h4>下游解锁（{{ downstreamEdges.length }}）</h4>
                <p v-if="downstreamEdges.length === 0" class="muted">无</p>
                <ul v-else>
                  <li v-for="edge in downstreamEdges" :key="edge.id">
                    {{ nodeTitle(edge.target) }}（{{ edge.type }}）
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <form class="tune-form" @submit.prevent="applyTuning">
            <h3>即时调参并重算</h3>
            <label>
              学习时长 minutes（分钟）
              <input
                v-model="tuneMinutes"
                type="number"
                min="0.1"
                step="any"
                data-testid="evidence-tune-minutes"
              />
            </label>
            <label>
              考点权重 weight（0–100）
              <input
                v-model="tuneWeight"
                type="number"
                min="0"
                max="100"
                step="any"
                data-testid="evidence-tune-weight"
              />
            </label>
            <label>
              当前掌握度 p（0–1）
              <input
                v-model="tuneP"
                type="number"
                min="0"
                max="1"
                step="any"
                data-testid="evidence-tune-p"
              />
            </label>
            <p v-if="tuneError !== ''" class="error" role="alert">{{ tuneError }}</p>
            <div class="tune-actions">
              <button
                type="submit"
                class="apply-btn"
                :disabled="tuneBusy || state === null || node === null"
                data-testid="evidence-tune-apply"
              >
                {{ tuneBusy ? '重算中…' : '应用并重算' }}
              </button>
              <span
                v-if="replanMs !== null"
                class="replan-badge"
                data-testid="evidence-replan-ms"
                :data-replan-ms="replanMs"
              >
                计划已刷新（{{ replanMs }} ms）
              </span>
            </div>
          </form>
        </section>
      </div>
    </aside>
  </div>
</template>

<style scoped>
.drawer-backdrop {
  position: fixed;
  inset: 0;
  z-index: 40;
  background: rgb(16 24 40 / 38%);
  display: flex;
  justify-content: flex-end;
}
.evidence-drawer {
  width: min(960px, 94vw);
  height: 100vh;
  background: #fff;
  display: flex;
  flex-direction: column;
  box-shadow: -12px 0 32px rgb(16 24 40 / 18%);
}
.drawer-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  padding: 14px 18px;
  border-bottom: 1px solid #e4e7ec;
}
.drawer-header h2 {
  margin: 0;
  font-size: 17px;
}
.drawer-subtitle {
  margin: 4px 0 0;
  font-size: 13px;
  color: #475467;
  display: flex;
  align-items: center;
  gap: 8px;
}
.mode-chip {
  font-size: 11px;
  padding: 1px 8px;
  border-radius: 999px;
  background: #eff6ff;
  color: #1d4ed8;
}
.close-btn,
.tool-btn,
.pill-btn {
  border: 1px solid #d0d5dd;
  border-radius: 6px;
  background: #fff;
  color: #344054;
  padding: 4px 10px;
  font-size: 12px;
  cursor: pointer;
}
.tool-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.pill-btn.active {
  border-color: #2563eb;
  background: #eff6ff;
  color: #1d4ed8;
}
.drawer-tabs {
  display: flex;
  gap: 6px;
  padding: 8px 18px;
  border-bottom: 1px solid #e4e7ec;
}
.drawer-tab {
  border: 1px solid transparent;
  background: transparent;
  color: #475467;
  padding: 6px 12px;
  border-radius: 6px;
  font-size: 13px;
  cursor: pointer;
}
.drawer-tab.active {
  background: #eff6ff;
  color: #1d4ed8;
  font-weight: 600;
}
.drawer-body {
  flex: 1;
  overflow-y: auto;
  padding: 14px 18px;
}
.evidence-pills,
.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
}
.spacer {
  flex: 1;
}
.page-indicator,
.zoom-label {
  font-size: 12px;
  color: #344054;
}
.notice {
  margin: 0 0 10px;
  padding: 8px 12px;
  border-radius: 8px;
  background: #f2f4f7;
  color: #344054;
  font-size: 13px;
}
.notice.warn {
  background: #fffaeb;
  color: #b54708;
  border: 1px solid #fedf89;
}
.source-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(220px, 1fr);
  gap: 14px;
}
@media (max-width: 960px) {
  .source-grid {
    grid-template-columns: 1fr;
  }
}
.pdf-stage {
  border: 1px solid #e4e7ec;
  border-radius: 8px;
  background: #f8fafc;
  padding: 12px;
  overflow: auto;
  min-height: 220px;
}
.viewport-box {
  position: relative;
  margin: 0 auto;
}
.pdf-canvas {
  display: block;
}
.bbox-overlay {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
.bbox-rect {
  fill: rgb(37 99 235 / 18%);
  stroke: #2563eb;
  stroke-width: 2;
}
.bitmap-fallback {
  max-width: 100%;
  height: auto;
  display: block;
  margin: 0 auto;
}
.side-blocks h3,
.exams-tab h3,
.explain-card h3,
.tune-form h3 {
  margin: 0 0 8px;
  font-size: 14px;
}
.block-list,
.exam-list,
.signal-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.block-item {
  border: 1px solid #e4e7ec;
  border-radius: 8px;
  padding: 8px 10px;
  cursor: pointer;
  background: #fff;
}
.block-item.highlighted {
  border-color: #2563eb;
  background: #eff6ff;
}
.block-item.flashing {
  outline: 2px solid #f79009;
  background: #fffaeb;
}
.block-item p {
  margin: 4px 0 0;
  font-size: 13px;
}
.block-meta {
  display: block;
  font-size: 11px;
  color: #667085;
}
.notes-box {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px dashed #d0d5dd;
}
.note-item {
  margin: 6px 0 0;
  padding: 8px;
  border-radius: 6px;
  background: #f9fafb;
  font-size: 12px;
  color: #344054;
}
.exam-card {
  border: 1px solid #e4e7ec;
  border-radius: 8px;
  padding: 10px 12px;
}
.exam-head {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
}
.share-chip {
  margin-left: auto;
  background: #ecfdf3;
  color: #067647;
  padding: 1px 8px;
  border-radius: 999px;
  font-size: 11px;
}
.explain-card,
.tune-form {
  border: 1px solid #e4e7ec;
  border-radius: 8px;
  padding: 12px;
  margin-bottom: 12px;
}
.dep-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  font-size: 13px;
}
.dep-grid h4 {
  margin: 0 0 6px;
  font-size: 13px;
}
.tune-form {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.tune-form label {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 13px;
}
.tune-form input {
  max-width: 220px;
  border: 1px solid #d0d5dd;
  border-radius: 6px;
  padding: 6px 8px;
}
.tune-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}
.apply-btn {
  border: 1px solid #2563eb;
  border-radius: 6px;
  background: #2563eb;
  color: #fff;
  padding: 6px 14px;
  font-size: 13px;
  cursor: pointer;
}
.apply-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.replan-badge {
  font-size: 12px;
  color: #067647;
}
.muted {
  color: #667085;
  font-size: 12px;
  margin: 0;
}
.error {
  color: #b42318;
  font-size: 12px;
  margin: 0;
}
</style>
