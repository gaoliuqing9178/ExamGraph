<script setup lang="ts">
import type {
  AudioAsset,
  CourseGraph,
  DiagramSpec,
  DocPage,
  Evidence,
  ExamQuestion,
  KnowledgeNode,
  LearnView,
  LearningEvent,
  Lecture,
  NodeProgress,
  UserStudyState,
} from '@examgraph/schema';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { getApiClient, type QuizQuestionProjection } from '../api/client.js';
import LearnAuxPanel from '../components/learn/LearnAuxPanel.vue';
import LearnBottomBar from '../components/learn/LearnBottomBar.vue';
import LearnOutline from '../components/learn/LearnOutline.vue';
import LearnTabs from '../components/learn/LearnTabs.vue';
import LearnViewContent from '../components/learn/LearnViewContent.vue';
import {
  buildOutlineItems,
  collectEvidenceRefs,
  orderedNodeIds,
  resolveInitialView,
  viewToMode,
  visibleLearnViews,
} from '../lib/learn.js';
import { paramsFromState } from '../lib/plan.js';
import { getOrCreateSubject, isAiExplainEnabled } from '../settings.js';
import { useAudioStore } from '../stores/audio.js';
import { useDiagramStore } from '../stores/diagram.js';
import { useLectureStore } from '../stores/lecture.js';
import { useLearnStore } from '../stores/learn.js';
import { usePlanStore } from '../stores/plan.js';
import { useUiStore } from '../stores/ui.js';

const route = useRoute();
const router = useRouter();
const ui = useUiStore();
const planStore = usePlanStore();
const lectureStore = useLectureStore();
const audioStore = useAudioStore();
const diagramStore = useDiagramStore();
const learnStore = useLearnStore();

const courseId = computed(() => String(route.params.id ?? ''));
const nodeId = computed(() => String(route.params.nodeId ?? ''));
const aiExplainEnabled = ref(isAiExplainEnabled());

const loading = ref(true);
const loadError = ref('');
const graph = ref<CourseGraph | null>(null);
const state = ref<UserStudyState | null>(null);
const activeView = ref<LearnView>('lecture');
const activeSectionId = ref('sec-tldr');
const audioMs = ref(0);
const elapsedSeconds = ref(0);
const busy = ref(false);
const misunderstoodBusy = ref(false);
const feedbackMessage = ref('');

const lecture = ref<Lecture | null>(null);
const lectureStatus = ref<'loading' | 'ready' | 'pending'>('loading');
const audioAsset = ref<AudioAsset | null>(null);
const audioStatus = ref<'loading' | 'ready' | 'pending' | 'missing'>('loading');
const diagramSpec = ref<DiagramSpec | null>(null);
const diagramStatus = ref<'loading' | 'ready' | 'pending' | 'missing'>('loading');
const docPage = ref<DocPage | null>(null);
const docPageStatus = ref<'loading' | 'ready' | 'missing'>('loading');
const highlightedBlocks = ref<string[]>([]);
const quizItems = ref<QuizQuestionProjection[]>([]);

const scrollContainer = ref<HTMLElement | null>(null);
let scrollSaveTimer: ReturnType<typeof setTimeout> | null = null;
let elapsedTimer: ReturnType<typeof setInterval> | null = null;
let eventFlushTimer: ReturnType<typeof setTimeout> | null = null;
let pendingEvents: { courseId: string; event: LearningEvent }[] = [];
let loadSeq = 0;
let userInteractedOnNode = false;
let restoredScrollTop = 0;
/** 仅在当前 Learn 组件挂载期内跨节点复用 graph/state；重新进入 /learn 会拉新，避免看到 /setup 或 /graph 之前的陈旧数据 */
let mountedCourseId: string | null = null;

const currentNode = computed<KnowledgeNode | null>(() =>
  graph.value?.nodes.find((node) => node.id === nodeId.value) ?? null,
);

const tabs = computed(() => visibleLearnViews(aiExplainEnabled.value));

const outlineItems = computed(() => buildOutlineItems(lecture.value, currentNode.value));

const evidenceList = computed(() => collectEvidenceRefs(currentNode.value, lecture.value));

const relatedExams = computed<ExamQuestion[]>(() => {
  if (graph.value === null) return [];
  return graph.value.exams.filter((exam) =>
    exam.allocations.some((allocation) => allocation.nodeId === nodeId.value),
  );
});

const nodeOrder = computed(() => orderedNodeIds(graph.value, planStore.plan));
const currentIndex = computed(() => nodeOrder.value.indexOf(nodeId.value));
const prevNodeId = computed(() =>
  currentIndex.value > 0 ? nodeOrder.value[currentIndex.value - 1]! : null,
);
const nextNodeId = computed(() =>
  currentIndex.value >= 0 && currentIndex.value < nodeOrder.value.length - 1
    ? nodeOrder.value[currentIndex.value + 1]!
    : null,
);

const isDone = computed(() => state.value?.done.includes(nodeId.value) ?? false);

const lectureBadge = computed(() => {
  if (lectureStatus.value === 'pending' || lectureStatus.value === 'loading') return '生成中';
  if (lecture.value?.status === 'degraded') return '精简版';
  return null;
});

const diagramBadge = computed(() => {
  if (diagramStatus.value === 'pending' || diagramStatus.value === 'loading') return '生成中';
  if (diagramSpec.value?.status === 'degraded') return '精简版';
  return null;
});

const audioBadge = computed(() => {
  if (audioStatus.value === 'pending') return '生成中';
  return null;
});

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function buildProgressSnapshot(override?: Partial<NodeProgress>): NodeProgress {
  const view = override?.view ?? activeView.value;
  const scrollY = override?.scrollY ?? Math.max(0, Math.round(scrollContainer.value?.scrollTop ?? 0));
  const sectionId = override?.sectionId ?? activeSectionId.value;
  const ms = override?.audioMs ?? audioMs.value;
  return {
    mode: override?.mode ?? viewToMode(view),
    view,
    ...(sectionId === '' ? {} : { sectionId }),
    scrollY,
    audioMs: Math.max(0, ms),
  };
}

function clearScrollSaveTimer(): void {
  if (scrollSaveTimer !== null) {
    clearTimeout(scrollSaveTimer);
    scrollSaveTimer = null;
  }
}

async function flushPendingEvents(): Promise<void> {
  if (eventFlushTimer !== null) {
    clearTimeout(eventFlushTimer);
    eventFlushTimer = null;
  }
  if (pendingEvents.length === 0) return;
  const batch = pendingEvents;
  pendingEvents = [];
  const byCourse = new Map<string, LearningEvent[]>();
  for (const item of batch) {
    const list = byCourse.get(item.courseId) ?? [];
    list.push(item.event);
    byCourse.set(item.courseId, list);
  }
  const client = getApiClient();
  for (const [targetCourseId, events] of byCourse.entries()) {
    try {
      await client.postEvents(targetCourseId, events);
    } catch {
      // 事件上报为尽力而为，不阻断学习流程
    }
  }
}

async function persistProgress(
  targetCourseId = courseId.value,
  targetNodeId = nodeId.value,
  override?: Partial<NodeProgress>,
): Promise<void> {
  if (targetCourseId === '' || targetNodeId === '' || state.value === null) return;
  const progress = buildProgressSnapshot(override);
  try {
    const client = getApiClient();
    const updated = await client.saveState(targetCourseId, {
      progress: { [targetNodeId]: progress },
    });
    if (targetCourseId === courseId.value) {
      state.value = updated;
    }
  } catch {
    // 非阻塞：离开或滚动写回失败不中断学习
  }
}

function queueLearningEvent(
  action: 'open' | 'view' | 'complete',
  targetCourseId = courseId.value,
  targetNodeId = nodeId.value,
  view: LearnView = activeView.value,
): void {
  if (targetCourseId === '' || targetNodeId === '') return;
  pendingEvents.push({
    courseId: targetCourseId,
    event: {
      id: `ev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
      userId: getOrCreateSubject(),
      courseId: targetCourseId,
      nodeId: targetNodeId,
      mode: viewToMode(view),
      action,
      seconds: elapsedSeconds.value,
      at: new Date().toISOString(),
    },
  });
  if (action === 'complete') {
    void flushPendingEvents();
    return;
  }
  if (eventFlushTimer === null) {
    eventFlushTimer = setTimeout(() => {
      void flushPendingEvents();
    }, 3000);
  }
}

async function loadDocPageFor(
  docId: string,
  page: number,
  blocks: readonly string[] = [],
  targetCourseId = courseId.value,
): Promise<void> {
  highlightedBlocks.value = [...blocks];
  const cached = learnStore.getCachedDocPage(targetCourseId, docId, page);
  if (cached !== null) {
    docPage.value = cached;
    docPageStatus.value = 'ready';
    return;
  }
  docPageStatus.value = 'loading';
  try {
    const loaded = await getApiClient().getDocPage(targetCourseId, docId, page);
    docPage.value = loaded;
    docPageStatus.value = 'ready';
    learnStore.cacheDocPage(targetCourseId, docId, page, loaded);
  } catch {
    docPage.value = null;
    docPageStatus.value = 'missing';
  }
}

async function loadNode(targetCourseId: string, targetNodeId: string): Promise<void> {
  loadSeq += 1;
  const seq = loadSeq;
  clearScrollSaveTimer();
  userInteractedOnNode = false;
  loading.value = true;
  loadError.value = '';
  feedbackMessage.value = '';
  aiExplainEnabled.value = isAiExplainEnabled();

  try {
    const client = getApiClient();
    const reuseLocalCourse = mountedCourseId === targetCourseId && graph.value !== null && state.value !== null;
    const [loadedState, loadedGraph] = await Promise.all([
      reuseLocalCourse && state.value !== null ? Promise.resolve(state.value) : client.getState(targetCourseId),
      reuseLocalCourse && graph.value !== null ? Promise.resolve(graph.value) : client.getGraph(targetCourseId),
    ]);
    if (seq !== loadSeq) return;
    mountedCourseId = targetCourseId;
    state.value = loadedState;
    graph.value = loadedGraph;

    // 复用同课程 Plan 缓存，避免切节点重复 POST /plan 触发默认限流
    let currentPlan = planStore.plan;
    const planMatchesCourse =
      currentPlan !== null &&
      (learnStore.planCourseId === targetCourseId ||
        loadedGraph.nodes.some((n) => currentPlan?.tasks.some((t) => t.nodeId === n.id)));
    if (!planMatchesCourse) {
      try {
        currentPlan = await client.createPlan(targetCourseId, {
          state: loadedState,
          params: paramsFromState(loadedState),
        });
        if (seq === loadSeq) {
          planStore.setPlan(currentPlan);
          learnStore.setPlanCourseId(targetCourseId);
        }
      } catch {
        currentPlan = null;
      }
    } else if (learnStore.planCourseId !== targetCourseId) {
      learnStore.setPlanCourseId(targetCourseId);
    }

    const recommendedModes =
      currentPlan?.tasks.find((task) => task.nodeId === targetNodeId)?.modes ??
      currentPlan?.design.judgments.find((item) => item.nodeId === targetNodeId)?.modes ??
      null;
    const savedProgress = loadedState.progress[targetNodeId] ?? null;
    const sessionView = learnStore.getSessionView(targetCourseId, targetNodeId);

    activeView.value = resolveInitialView({
      aiExplainEnabled: aiExplainEnabled.value,
      sessionView,
      savedProgress,
      recommendedModes,
      preferPractice: route.query['selfcheck'] === '1',
    });
    audioMs.value = savedProgress?.audioMs ?? 0;
    activeSectionId.value = savedProgress?.sectionId ?? 'sec-tldr';
    restoredScrollTop = savedProgress?.scrollY ?? 0;

    const cachedLecture = lectureStore.getLecture(targetNodeId);
    lecture.value = cachedLecture;
    lectureStatus.value = cachedLecture !== null ? 'ready' : 'loading';
    const cachedAudio = audioStore.getAsset(targetNodeId);
    audioAsset.value = cachedAudio;
    audioStatus.value =
      cachedAudio !== null
        ? 'ready'
        : learnStore.audioMissingCourses[targetCourseId] === true
          ? 'missing'
          : 'loading';
    const cachedDiagram = diagramStore.getSpec(targetNodeId);
    diagramSpec.value = cachedDiagram;
    diagramStatus.value =
      cachedDiagram !== null
        ? 'ready'
        : learnStore.diagramMissingCourses[targetCourseId] === true
          ? 'missing'
          : 'loading';

    loading.value = false;
    await nextTick();
    if (seq !== loadSeq) return;
    if (scrollContainer.value !== null && savedProgress?.scrollY !== undefined) {
      scrollContainer.value.scrollTop = savedProgress.scrollY;
    }

    const node = loadedGraph.nodes.find((item) => item.id === targetNodeId) ?? null;
    const pagePromise =
      node === null
        ? Promise.resolve()
        : loadDocPageFor(
            node.pageSpan.docId,
            node.pageSpan.from,
            node.evidence[0]?.blocks ?? [],
            targetCourseId,
          );

    const lecturePromise =
      cachedLecture !== null
        ? Promise.resolve({ status: 'ready' as const, lecture: cachedLecture })
        : client
            .getLecture(targetCourseId, targetNodeId)
            .catch(() => ({ status: 'pending' as const }));
    const audioPromise =
      cachedAudio !== null
        ? Promise.resolve({ status: 'ready' as const, asset: cachedAudio })
        : learnStore.audioMissingCourses[targetCourseId] === true
          ? Promise.resolve({ status: 'missing' as const })
          : client.getAudio(targetCourseId, targetNodeId);
    const diagramPromise =
      cachedDiagram !== null
        ? Promise.resolve({ status: 'ready' as const, spec: cachedDiagram })
        : learnStore.diagramMissingCourses[targetCourseId] === true
          ? Promise.resolve({ status: 'missing' as const })
          : client.getDiagram(targetCourseId, targetNodeId);
    const cachedQuiz = learnStore.getCachedQuiz(targetCourseId, targetNodeId);
    const quizPromise =
      cachedQuiz !== null
        ? Promise.resolve(cachedQuiz)
        : client.getQuiz(targetCourseId, { nodeId: targetNodeId }).catch(() => []);

    const [lectureRes, audioRes, diagramRes, quizRes] = await Promise.all([
      lecturePromise,
      audioPromise,
      diagramPromise,
      quizPromise,
      pagePromise,
    ]);
    if (seq !== loadSeq) return;

    if (lectureRes.status === 'ready') {
      lecture.value = lectureRes.lecture;
      lectureStatus.value = 'ready';
      lectureStore.setLecture(targetNodeId, lectureRes.lecture);
    } else {
      lectureStatus.value = 'pending';
    }

    if (audioRes.status === 'ready') {
      audioAsset.value = audioRes.asset;
      audioStatus.value = 'ready';
      audioStore.setAsset(targetNodeId, audioRes.asset);
    } else {
      audioStatus.value = audioRes.status;
      if (audioRes.status === 'missing') learnStore.markAudioMissing(targetCourseId);
    }

    if (diagramRes.status === 'ready') {
      diagramSpec.value = diagramRes.spec;
      diagramStatus.value = 'ready';
      diagramStore.setSpec(targetNodeId, diagramRes.spec);
    } else {
      diagramStatus.value = diagramRes.status;
      if (diagramRes.status === 'missing') learnStore.markDiagramMissing(targetCourseId);
    }

    quizItems.value = quizRes;
    learnStore.cacheQuiz(targetCourseId, targetNodeId, quizRes);
    await nextTick();
    if (seq !== loadSeq) return;
    if (scrollContainer.value !== null && savedProgress?.scrollY !== undefined && !userInteractedOnNode) {
      scrollContainer.value.scrollTop = savedProgress.scrollY;
    }
    queueLearningEvent('open', targetCourseId, targetNodeId, activeView.value);
  } catch (error) {
    if (seq !== loadSeq) return;
    loadError.value = errorMessage(error);
    loading.value = false;
  }
}

function handleSelectView(view: LearnView): void {
  clearScrollSaveTimer();
  userInteractedOnNode = true;
  activeView.value = view;
  learnStore.setSessionView(courseId.value, nodeId.value, view);
  void persistProgress(courseId.value, nodeId.value, { view, mode: viewToMode(view) });
  queueLearningEvent('view', courseId.value, nodeId.value, view);
}

function handleSelectSection(sectionId: string): void {
  clearScrollSaveTimer();
  userInteractedOnNode = true;
  activeSectionId.value = sectionId;
  const target = document.getElementById(sectionId);
  let targetScrollTop = Math.max(0, Math.round(scrollContainer.value?.scrollTop ?? 0));
  if (target !== null && scrollContainer.value !== null) {
    targetScrollTop = Math.max(0, target.offsetTop - 16);
    scrollContainer.value.scrollTop = targetScrollTop;
  }
  void persistProgress(courseId.value, nodeId.value, { sectionId, scrollY: targetScrollTop });
}

function handleScroll(): void {
  const scroller = scrollContainer.value;
  if (scroller === null) return;
  const scrollTop = Math.round(scroller.scrollTop);
  if (scrollTop !== restoredScrollTop) userInteractedOnNode = true;
  // 联动左侧大纲高亮当前最接近视口顶部的段落
  for (const item of [...outlineItems.value].reverse()) {
    const el = document.getElementById(item.id);
    if (el !== null && el.offsetTop - 40 <= scrollTop) {
      activeSectionId.value = item.id;
      break;
    }
  }
  // 调度前快照目标节点与状态，避免切换节点后定时器惰性串写到新节点
  const snapCourse = courseId.value;
  const snapNode = nodeId.value;
  const snapView = activeView.value;
  const snapSection = activeSectionId.value;
  const snapAudioMs = audioMs.value;
  clearScrollSaveTimer();
  scrollSaveTimer = setTimeout(() => {
    scrollSaveTimer = null;
    void persistProgress(snapCourse, snapNode, {
      view: snapView,
      mode: viewToMode(snapView),
      sectionId: snapSection,
      scrollY: scrollTop,
      audioMs: snapAudioMs,
    });
  }, 250);
}

function handleUpdateAudioMs(ms: number): void {
  clearScrollSaveTimer();
  userInteractedOnNode = true;
  audioMs.value = ms;
  void persistProgress(courseId.value, nodeId.value, { audioMs: ms });
}

function handleLocateEvidence(ev: Evidence): void {
  handleSelectView('source');
  void loadDocPageFor(ev.docId, ev.page, ev.blocks);
}

async function handleSubmitMisunderstood(): Promise<void> {
  if (state.value === null || misunderstoodBusy.value) return;
  misunderstoodBusy.value = true;
  feedbackMessage.value = '';
  try {
    const updatedPlan = await getApiClient().createPlan(courseId.value, {
      state: state.value,
      params: paramsFromState(state.value),
      addMisunderstood: [nodeId.value],
    });
    planStore.setPlan(updatedPlan);
    learnStore.setPlanCourseId(courseId.value);
    feedbackMessage.value = '已记录反馈，下次二次判定难懂度 +0.25';
    ui.pushToast('已记录“没懂”反馈并更新推荐优先级', 'success');
  } catch (error) {
    ui.pushToast(errorMessage(error), 'error');
  } finally {
    misunderstoodBusy.value = false;
  }
}

async function handleMarkComplete(): Promise<void> {
  if (state.value === null || busy.value) return;
  busy.value = true;
  try {
    const done = state.value.done.includes(nodeId.value)
      ? state.value.done
      : [...state.value.done, nodeId.value];
    const updated = await getApiClient().saveState(courseId.value, {
      done,
      nodeStates: {
        ...state.value.nodeStates,
        [nodeId.value]: {
          p: 0.9,
          source: 'completed',
          updatedAt: new Date().toISOString(),
        },
      },
    });
    state.value = updated;
    queueLearningEvent('complete', courseId.value, nodeId.value, activeView.value);
    ui.pushToast('已标记完成', 'success');
  } catch (error) {
    ui.pushToast(errorMessage(error), 'error');
  } finally {
    busy.value = false;
  }
}

async function persistCurrentIfDirty(targetCourseId: string, targetNodeId: string): Promise<void> {
  clearScrollSaveTimer();
  const saved = state.value?.progress[targetNodeId];
  // 若用户在 AI 关闭状态下仅被动查看而未交互，不覆盖原本保存的 AI 视图
  if (!aiExplainEnabled.value && !userInteractedOnNode && saved !== undefined) return;
  await persistProgress(targetCourseId, targetNodeId);
}

async function navigateNode(targetId: string | null): Promise<void> {
  if (targetId === null) return;
  await persistCurrentIfDirty(courseId.value, nodeId.value);
  await flushPendingEvents();
  await router.push(`/c/${encodeURIComponent(courseId.value)}/learn/${encodeURIComponent(targetId)}`);
}

function startResize(side: 'left' | 'right', event: PointerEvent): void {
  const startX = event.clientX;
  const startWidth = side === 'left' ? learnStore.leftWidth : learnStore.rightWidth;
  const onMove = (moveEvent: PointerEvent): void => {
    const delta = moveEvent.clientX - startX;
    if (side === 'left') learnStore.setLeftWidth(startWidth + delta);
    else learnStore.setRightWidth(startWidth - delta);
  };
  const onUp = (): void => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
}

watch([courseId, nodeId], ([nextCourse, nextNode], [prevCourse, prevNode]) => {
  clearScrollSaveTimer();
  if (prevCourse !== undefined && prevNode !== undefined && (prevCourse !== nextCourse || prevNode !== nextNode)) {
    void persistCurrentIfDirty(prevCourse, prevNode);
    void flushPendingEvents();
  }
  elapsedSeconds.value = 0;
  void loadNode(nextCourse, nextNode);
});

onMounted(() => {
  elapsedTimer = setInterval(() => {
    elapsedSeconds.value += 1;
  }, 1000);
  void loadNode(courseId.value, nodeId.value);
});

onBeforeUnmount(() => {
  clearScrollSaveTimer();
  if (elapsedTimer !== null) clearInterval(elapsedTimer);
  void persistCurrentIfDirty(courseId.value, nodeId.value);
  void flushPendingEvents();
});
</script>

<template>
  <section
    class="learn-page"
    data-testid="learn-page"
    data-route="learn"
    :data-course-id="courseId"
    :data-node-id="nodeId"
  >
    <p v-if="loading" data-testid="learn-loading">正在加载学习页…</p>
    <p v-if="loadError !== ''" class="error" role="alert" data-testid="learn-error">
      {{ loadError }}
    </p>

    <template v-if="!loading && loadError === ''">
      <div
        class="learn-grid"
        :style="{
          gridTemplateColumns: `${learnStore.leftWidth}px 6px minmax(0, 1fr) 6px ${learnStore.rightWidth}px`,
        }"
      >
        <div class="pane pane-left">
          <LearnOutline
            :node-title="currentNode?.title ?? nodeId"
            :items="outlineItems"
            :active-id="activeSectionId"
            @select-section="handleSelectSection"
          />
        </div>

        <div
          class="resize-handle"
          role="separator"
          aria-orientation="vertical"
          aria-label="调整左栏宽度"
          data-testid="resize-left"
          @pointerdown="startResize('left', $event)"
        />

        <main class="pane pane-center">
          <LearnTabs
            :tabs="tabs"
            :active-view="activeView"
            :lecture-badge="lectureBadge"
            :diagram-badge="diagramBadge"
            :audio-badge="audioBadge"
            @select="handleSelectView"
          />
          <div
            ref="scrollContainer"
            class="scroll-area"
            data-testid="learn-scroll-container"
            @scroll="handleScroll"
          >
            <LearnViewContent
              :course-id="courseId"
              :node-id="nodeId"
              :node="currentNode"
              :active-view="activeView"
              :lecture="lecture"
              :lecture-status="lectureStatus"
              :audio-asset="audioAsset"
              :audio-status="audioStatus"
              :audio-ms="audioMs"
              :diagram-spec="diagramSpec"
              :diagram-status="diagramStatus"
              :doc-page="docPage"
              :doc-page-status="docPageStatus"
              :highlighted-blocks="highlightedBlocks"
              :quiz-items="quizItems"
              @locate-evidence="handleLocateEvidence"
              @update-audio-ms="handleUpdateAudioMs"
              @switch-view="handleSelectView"
            />
          </div>
        </main>

        <div
          class="resize-handle"
          role="separator"
          aria-orientation="vertical"
          aria-label="调整右栏宽度"
          data-testid="resize-right"
          @pointerdown="startResize('right', $event)"
        />

        <div class="pane pane-right">
          <LearnAuxPanel
            :course-id="courseId"
            :node="currentNode"
            :evidence="evidenceList"
            :exams="relatedExams"
            :submitting="misunderstoodBusy"
            :feedback-message="feedbackMessage"
            @locate-evidence="handleLocateEvidence"
            @submit-misunderstood="handleSubmitMisunderstood"
          />
        </div>
      </div>

      <LearnBottomBar
        :has-prev="prevNodeId !== null"
        :has-next="nextNodeId !== null"
        :is-done="isDone"
        :elapsed-seconds="elapsedSeconds"
        :busy="busy"
        @prev="navigateNode(prevNodeId)"
        @next="navigateNode(nextNodeId)"
        @practice="handleSelectView('practice')"
        @complete="handleMarkComplete"
      />
    </template>
  </section>
</template>

<style scoped>
.learn-page {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.error {
  color: #b42318;
  background: #fef3f2;
  border: 1px solid #fecdca;
  border-radius: 8px;
  padding: 8px 12px;
}
.learn-grid {
  display: grid;
  align-items: stretch;
  gap: 0;
  min-height: 560px;
}
.pane {
  border: 1px solid #e4e7ec;
  border-radius: 10px;
  padding: 12px;
  background: #fff;
  overflow: hidden;
}
.pane-center {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.scroll-area {
  position: relative;
  overflow-y: auto;
  height: 500px;
  padding-right: 4px;
}
.resize-handle {
  cursor: col-resize;
  background: transparent;
}
.resize-handle:hover {
  background: #dbeafe;
  border-radius: 4px;
}
</style>
