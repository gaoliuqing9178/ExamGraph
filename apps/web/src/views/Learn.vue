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

import { getApiClient, type AudioPendingMeta, type QuizQuestionProjection } from '../api/client.js';
import { ApiError } from '../api/errors.js';
import LearnAuxPanel from '../components/learn/LearnAuxPanel.vue';
import EvidenceDrawer from '../components/EvidenceDrawer.vue';
import LearnBottomBar from '../components/learn/LearnBottomBar.vue';
import LearnOutline from '../components/learn/LearnOutline.vue';
import LearnTabs from '../components/learn/LearnTabs.vue';
import LearnViewContent from '../components/learn/LearnViewContent.vue';
import type { InlineSummaryInfo, SelfcheckSummaryInfo } from '../components/learn/PracticeView.vue';
import {
  buildOutlineItems,
  collectEvidenceRefs,
  orderedNodeIds,
  resolveInitialView,
  viewToMode,
  visibleLearnViews,
} from '../lib/learn.js';
import { formatQuotaExceededMessage } from '../lib/listen.js';
import { diffPlans, paramsFromState } from '../lib/plan.js';
import { computeCompleteMastery, computeInlineMastery, computeSelfcheckMastery } from '../lib/practice.js';
import { getOrCreateSubject, getVoiceProfileId, isAiExplainEnabled } from '../settings.js';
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
const lectureGeneratedAt = ref<string | null>(null);
const lectureStatus = ref<'loading' | 'ready' | 'pending' | 'error'>('loading');
const lectureError = ref('');
const audioAsset = ref<AudioAsset | null>(null);
const audioStatus = ref<'loading' | 'ready' | 'pending' | 'none' | 'failed' | 'missing' | 'error'>('loading');
const audioMeta = ref<AudioPendingMeta | null>(null);
const audioGenerateError = ref('');
const audioGenerating = ref(false);
const voiceProfileId = ref(getVoiceProfileId());
let audioPollTimer: ReturnType<typeof setTimeout> | null = null;
let audioPollSeq = 0;
const diagramSpec = ref<DiagramSpec | null>(null);
const diagramStatus = ref<'loading' | 'ready' | 'pending' | 'missing' | 'error'>('loading');
const diagramSeq = ref(0);
const diagramAnchorHits = ref<number | null>(null);
const diagramAnchorTotal = ref<number | null>(null);
const diagramVariantBusy = ref(false);
const diagramVariantError = ref('');
let diagramSseSub: { close: () => void } | null = null;
let diagramPollTimer: ReturnType<typeof setTimeout> | null = null;
let diagramWatchSeq = 0;
const docPage = ref<DocPage | null>(null);
const docPageStatus = ref<'idle' | 'loading' | 'ready' | 'missing' | 'error'>('idle');
const docPageError = ref('');
const highlightedBlocks = ref<string[]>([]);
const drawerOpen = ref(false);
const drawerEvidence = ref<Evidence | null>(null);
const quizItems = ref<QuizQuestionProjection[]>([]);
const quizError = ref('');
let loadedQuizKey: string | null = null;
let loadedDocPageTarget: { courseId: string; docId: string; page: number; blocks: string[] } | null = null;
const inlineSummary = ref<InlineSummaryInfo | null>(null);
const selfcheckSummary = ref<SelfcheckSummaryInfo | null>(null);

const VIEW_SAVE_DEBOUNCE_MS = 900;
const scrollContainer = ref<HTMLElement | null>(null);
let scrollSaveTimer: ReturnType<typeof setTimeout> | null = null;
let viewSaveTimer: ReturnType<typeof setTimeout> | null = null;
let elapsedTimer: ReturnType<typeof setInterval> | null = null;
let eventFlushTimer: ReturnType<typeof setTimeout> | null = null;
let pendingEvents: { courseId: string; event: LearningEvent }[] = [];
let loadSeq = 0;
let userInteractedOnNode = false;
let progressDirtyOnNode = false;
let restoredScrollTop = 0;
/** P2 去重：记录 navigateNode 已在跳转前落盘的来源节点键，防止 watch([courseId, nodeId]) 重复 POST /state */
let persistedBeforeRouteKey: string | null = null;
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
  if (lectureStatus.value === 'error') return '加载失败';
  if (lectureStatus.value === 'pending' || lectureStatus.value === 'loading') return '生成中';
  if (
    lecture.value !== null &&
    (lecture.value.status === 'degraded' || lecture.value.sourceCoverage < 0.6)
  ) {
    return '精简版';
  }
  return null;
});

const diagramBadge = computed(() => {
  if (diagramStatus.value === 'pending' || diagramStatus.value === 'loading') return '生成中';
  if (diagramSpec.value?.status === 'degraded') return '精简版';
  return null;
});

const audioBadge = computed(() => {
  if (audioStatus.value === 'pending' && Boolean(audioMeta.value?.jobId)) return '生成中';
  return null;
});

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function formatLoadError(error: unknown, resourceLabel: string): string {
  if (error instanceof ApiError && error.status === 429) {
    return `请求过于频繁（HTTP 429），无法加载${resourceLabel}，请稍后重试。`;
  }
  return errorMessage(error);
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
  if (viewSaveTimer !== null) {
    clearTimeout(viewSaveTimer);
    viewSaveTimer = null;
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
  options?: { keepalive?: boolean },
): Promise<void> {
  if (targetCourseId === '' || targetNodeId === '' || state.value === null) return;
  const progress = buildProgressSnapshot(override);
  try {
    const client = getApiClient();
    await client.saveState(
      targetCourseId,
      {
        progress: { [targetNodeId]: progress },
      },
      options,
    );
    // 仅合并目标节点进度，避免旧节点的迟到响应覆盖新节点快照
    if (targetCourseId === courseId.value && state.value !== null) {
      if (targetNodeId === nodeId.value) progressDirtyOnNode = false;
      state.value = {
        ...state.value,
        progress: {
          ...state.value.progress,
          [targetNodeId]: progress,
        },
      };
    }
  } catch {
    // 非阻塞：离开或滚动写回失败不中断学习
  }
}

function clearAudioPoll(): void {
  audioPollSeq += 1;
  if (audioPollTimer !== null) {
    clearTimeout(audioPollTimer);
    audioPollTimer = null;
  }
}

function scheduleAudioPoll(targetCourseId: string, targetNodeId: string, attempt = 0): void {
  clearAudioPoll();
  if (attempt >= 180) {
    audioGenerating.value = false;
    return;
  }
  const seq = audioPollSeq;
  const delayMs = attempt < 10 ? 150 : attempt < 25 ? 400 : 1000;
  audioPollTimer = setTimeout(async () => {
    audioPollTimer = null;
    if (seq !== audioPollSeq || targetCourseId !== courseId.value || targetNodeId !== nodeId.value) {
      return;
    }
    const res = await getApiClient().getAudio(targetCourseId, targetNodeId);
    if (seq !== audioPollSeq || targetCourseId !== courseId.value || targetNodeId !== nodeId.value) {
      return;
    }
    if (res.status === 'ready') {
      audioAsset.value = res.asset;
      audioStatus.value = 'ready';
      audioMeta.value = null;
      audioGenerating.value = false;
      audioStore.setAsset(targetNodeId, res.asset);
      learnStore.clearAudioMissing(targetCourseId, targetNodeId);
      return;
    }
    if (res.status === 'failed' || res.status === 'none') {
      audioStatus.value = res.status;
      audioMeta.value = res.meta ?? null;
      audioGenerating.value = false;
      return;
    }
    if (res.status === 'missing') {
      audioStatus.value = 'missing';
      audioMeta.value = null;
      audioGenerating.value = false;
      return;
    }
    if (res.status === 'pending') {
      audioStatus.value = 'pending';
      audioMeta.value = res.meta ?? audioMeta.value;
    }
    scheduleAudioPoll(targetCourseId, targetNodeId, attempt + 1);
  }, delayMs);
}

function queueLearningEvent(
  action: 'open' | 'view' | 'audio_play' | 'audio_end' | 'practice' | 'complete',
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
  if (action === 'complete' || action === 'practice') {
    void flushPendingEvents();
    return;
  }
  if (eventFlushTimer === null) {
    eventFlushTimer = setTimeout(() => {
      void flushPendingEvents();
    }, 15_000);
  }
}

async function loadDocPageFor(
  docId: string,
  page: number,
  blocks: readonly string[] = [],
  targetCourseId = courseId.value,
  seq = loadSeq,
): Promise<void> {
  highlightedBlocks.value = [...blocks];
  loadedDocPageTarget = { courseId: targetCourseId, docId, page, blocks: [...blocks] };
  docPageError.value = '';
  const cached = learnStore.getCachedDocPage(targetCourseId, docId, page);
  if (cached !== null) {
    docPage.value = cached;
    docPageStatus.value = 'ready';
    return;
  }
  docPageStatus.value = 'loading';
  try {
    const loaded = await getApiClient().getDocPage(targetCourseId, docId, page);
    if (seq !== loadSeq) return;
    docPage.value = loaded;
    docPageStatus.value = 'ready';
    learnStore.cacheDocPage(targetCourseId, docId, page, loaded);
  } catch (error) {
    if (seq !== loadSeq) return;
    docPage.value = null;
    if (error instanceof ApiError && error.status === 404) {
      docPageStatus.value = 'missing';
    } else {
      docPageStatus.value = 'error';
      docPageError.value = formatLoadError(error, '原页');
    }
  }
}

async function loadLectureFor(
  targetCourseId: string,
  targetNodeId: string,
  seq = loadSeq,
): Promise<void> {
  const cachedLecture = lectureStore.getLecture(targetNodeId);
  if (cachedLecture !== null) {
    lecture.value = cachedLecture;
    lectureGeneratedAt.value = lectureStore.getGeneratedAt(targetNodeId);
    lectureStatus.value = 'ready';
    lectureError.value = '';
    return;
  }
  lectureStatus.value = 'loading';
  lectureError.value = '';
  try {
    const lectureRes = await getApiClient().getLecture(targetCourseId, targetNodeId);
    if (seq !== loadSeq) return;
    if (lectureRes.status === 'ready') {
      lecture.value = lectureRes.lecture;
      lectureGeneratedAt.value = lectureRes.generatedAt ?? null;
      lectureStatus.value = 'ready';
      lectureStore.setLecture(targetNodeId, lectureRes.lecture, lectureRes.generatedAt);
    } else {
      lectureGeneratedAt.value = null;
      lectureStatus.value = 'pending';
    }
  } catch (error) {
    if (seq !== loadSeq) return;
    lectureGeneratedAt.value = null;
    lectureStatus.value = 'error';
    lectureError.value = formatLoadError(error, '讲义');
  }
}

async function loadQuizFor(
  targetCourseId: string,
  targetNodeId: string,
  seq = loadSeq,
): Promise<void> {
  const key = `${targetCourseId}::${targetNodeId}`;
  quizError.value = '';
  const cachedQuiz = learnStore.getCachedQuiz(targetCourseId, targetNodeId);
  if (cachedQuiz !== null) {
    quizItems.value = cachedQuiz;
    loadedQuizKey = key;
    return;
  }
  try {
    const items = await getApiClient().getQuiz(targetCourseId, { nodeId: targetNodeId });
    if (seq !== loadSeq) return;
    quizItems.value = items;
    loadedQuizKey = key;
    learnStore.cacheQuiz(targetCourseId, targetNodeId, items);
  } catch (error) {
    if (seq !== loadSeq) return;
    quizItems.value = [];
    loadedQuizKey = null;
    quizError.value = formatLoadError(error, '练习');
  }
}

async function prefetchCourseLearningAssets(
  targetCourseId: string,
  loadedGraph: CourseGraph,
): Promise<void> {
  const client = getApiClient();
  const tasks: Promise<void>[] = [];

  if (learnStore.prefetchedLecturesCourses[targetCourseId] !== true) {
    tasks.push(
      client
        .getLectures(targetCourseId)
        .then((res) => {
          for (const item of res.lectures) {
            lectureStore.setLecture(item.nodeId, item, res.generatedAtByNode[item.nodeId]);
          }
          learnStore.markLecturesPrefetched(targetCourseId);
        })
        .catch(() => {
          // 批量预取失败时静默回退单节点拉取与错误提示
        }),
    );
  }

  if (learnStore.prefetchedDocPagesCourses[targetCourseId] !== true) {
    const pagesByDoc = new Map<string, Set<number>>();
    for (const node of loadedGraph.nodes) {
      const pageSet = pagesByDoc.get(node.pageSpan.docId) ?? new Set<number>();
      pageSet.add(node.pageSpan.from);
      pagesByDoc.set(node.pageSpan.docId, pageSet);
    }
    const entries = [...pagesByDoc.entries()];
    if (entries.length === 0) {
      learnStore.markDocPagesPrefetched(targetCourseId);
    } else {
      tasks.push(
        Promise.all(
          entries.map(async ([docId, pageSet]) => {
            const sorted = [...pageSet].sort((a, b) => a - b);
            for (let i = 0; i < sorted.length; i += 200) {
              const chunk = sorted.slice(i, i + 200);
              const fetched = await client.getDocPages(targetCourseId, docId, chunk);
              for (const docPageItem of fetched) {
                learnStore.cacheDocPage(targetCourseId, docId, docPageItem.page, docPageItem);
              }
            }
          }),
        )
          .then(() => {
            learnStore.markDocPagesPrefetched(targetCourseId);
          })
          .catch(() => {
            // 批量原页预取失败时回退单页按需加载
          }),
      );
    }
  }

  if (tasks.length > 0) await Promise.all(tasks);
}

async function loadNode(targetCourseId: string, targetNodeId: string): Promise<void> {
  loadSeq += 1;
  const seq = loadSeq;
  clearScrollSaveTimer();
  clearAudioPoll();
  userInteractedOnNode = false;
  progressDirtyOnNode = false;
  loading.value = true;
  loadError.value = '';
  feedbackMessage.value = '';
  inlineSummary.value = null;
  selfcheckSummary.value = null;
  audioGenerateError.value = '';
  audioGenerating.value = false;
  audioMeta.value = null;
  voiceProfileId.value = getVoiceProfileId();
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

    // 课程级批量预取讲义与各节点首页原文，避免默认 60/min 限流下快切节点触发 429
    await prefetchCourseLearningAssets(targetCourseId, loadedGraph);
    if (seq !== loadSeq) return;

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
    lectureGeneratedAt.value = cachedLecture !== null ? lectureStore.getGeneratedAt(targetNodeId) : null;
    lectureStatus.value = cachedLecture !== null ? 'ready' : 'loading';
    lectureError.value = '';
    docPage.value = null;
    docPageStatus.value = 'idle';
    docPageError.value = '';
    loadedDocPageTarget = null;
    quizItems.value = [];
    quizError.value = '';
    loadedQuizKey = null;
    const cachedAudio = audioStore.getAsset(targetNodeId);
    audioAsset.value = cachedAudio;
    audioStatus.value =
      cachedAudio !== null
        ? 'ready'
        : learnStore.isAudioMissing(targetCourseId, targetNodeId)
          ? 'missing'
          : 'loading';
    const cachedDiagramEntry = diagramStore.getEntry(targetCourseId, targetNodeId);
    diagramSpec.value = cachedDiagramEntry?.spec ?? null;
    diagramSeq.value = cachedDiagramEntry?.seq ?? 0;
    diagramAnchorHits.value = cachedDiagramEntry?.anchorHits ?? null;
    diagramAnchorTotal.value = cachedDiagramEntry?.anchorTotal ?? null;
    diagramVariantError.value = '';
    diagramVariantBusy.value = false;
    clearDiagramWatch();
    diagramStatus.value =
      cachedDiagramEntry !== null
        ? 'ready'
        : learnStore.isDiagramMissing(targetCourseId, targetNodeId)
          ? 'missing'
          : 'loading';

    loading.value = false;
    await nextTick();
    if (seq !== loadSeq) return;
    if (scrollContainer.value !== null && savedProgress?.scrollY !== undefined) {
      scrollContainer.value.scrollTop = savedProgress.scrollY;
    }

    const node = loadedGraph.nodes.find((item) => item.id === targetNodeId) ?? null;
    // 仅在当前视图需要时按需拉取原页与练习，避免连续切节点撞上 60/min 限流
    const pagePromise =
      node !== null && activeView.value === 'source'
        ? loadDocPageFor(
            node.pageSpan.docId,
            node.pageSpan.from,
            node.evidence[0]?.blocks ?? [],
            targetCourseId,
            seq,
          )
        : Promise.resolve();

    const lecturePromise = loadLectureFor(targetCourseId, targetNodeId, seq);
    const audioPromise =
      cachedAudio !== null
        ? Promise.resolve({ status: 'ready' as const, asset: cachedAudio })
        : learnStore.isAudioMissing(targetCourseId, targetNodeId)
          ? Promise.resolve({ status: 'missing' as const })
          : client.getAudio(targetCourseId, targetNodeId);
    const diagramPromise =
      cachedDiagramEntry !== null
        ? Promise.resolve({
            status: 'ready' as const,
            spec: cachedDiagramEntry.spec,
            seq: cachedDiagramEntry.seq,
            svgUrl: cachedDiagramEntry.svgUrl,
            anchorHits: cachedDiagramEntry.anchorHits,
            anchorTotal: cachedDiagramEntry.anchorTotal,
          })
        : learnStore.isDiagramMissing(targetCourseId, targetNodeId)
          ? Promise.resolve({ status: 'missing' as const })
          : client.getDiagram(targetCourseId, targetNodeId);
    const quizPromise =
      activeView.value === 'practice'
        ? loadQuizFor(targetCourseId, targetNodeId, seq)
        : Promise.resolve();

    const [audioRes, diagramRes] = await Promise.all([
      audioPromise,
      diagramPromise,
      lecturePromise,
      quizPromise,
      pagePromise,
    ]);
    if (seq !== loadSeq) return;

    if (audioRes.status === 'ready') {
      audioAsset.value = audioRes.asset;
      audioStatus.value = 'ready';
      audioMeta.value = null;
      audioStore.setAsset(targetNodeId, audioRes.asset);
      learnStore.clearAudioMissing(targetCourseId, targetNodeId);
    } else if (audioRes.status === 'pending' || audioRes.status === 'none' || audioRes.status === 'failed') {
      audioStatus.value = audioRes.status;
      audioMeta.value = audioRes.meta ?? null;
      if (audioRes.status === 'pending' && Boolean(audioRes.meta?.jobId)) {
        audioGenerating.value = true;
        scheduleAudioPoll(targetCourseId, targetNodeId, 0);
      }
    } else {
      audioStatus.value = audioRes.status;
      audioMeta.value = null;
      if (audioRes.status === 'missing') learnStore.markAudioMissing(targetCourseId, targetNodeId);
    }

    if (diagramRes.status === 'ready') {
      applyDiagramReady(targetCourseId, targetNodeId, diagramRes);
      prefetchQueuedDiagrams(targetCourseId, targetNodeId);
    } else {
      diagramStatus.value = diagramRes.status;
      if (diagramRes.status === 'missing') {
        learnStore.markDiagramMissing(targetCourseId, targetNodeId);
      } else if (diagramRes.status === 'pending') {
        watchDiagramJob(targetCourseId, targetNodeId, diagramRes.jobId);
      }
    }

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

function selectView(view: LearnView, skipSourceLoad = false): void {
  clearScrollSaveTimer();
  userInteractedOnNode = true;
  progressDirtyOnNode = true;
  activeView.value = view;
  const snapCourse = courseId.value;
  const snapNode = nodeId.value;
  const snapSection = activeSectionId.value;
  const snapScrollTop = Math.max(0, Math.round(scrollContainer.value?.scrollTop ?? 0));
  const snapAudioMs = audioMs.value;
  learnStore.setSessionView(snapCourse, snapNode, view);
  viewSaveTimer = setTimeout(() => {
    viewSaveTimer = null;
    void persistProgress(snapCourse, snapNode, {
      view,
      mode: viewToMode(view),
      sectionId: snapSection,
      scrollY: snapScrollTop,
      audioMs: snapAudioMs,
    });
  }, VIEW_SAVE_DEBOUNCE_MS);
  queueLearningEvent('view', snapCourse, snapNode, view);
  if (
    !skipSourceLoad &&
    view === 'source' &&
    docPageStatus.value === 'idle' &&
    currentNode.value !== null
  ) {
    void loadDocPageFor(
      currentNode.value.pageSpan.docId,
      currentNode.value.pageSpan.from,
      currentNode.value.evidence[0]?.blocks ?? [],
      snapCourse,
      loadSeq,
    );
  }
  if (view === 'practice' && loadedQuizKey !== `${snapCourse}::${snapNode}`) {
    void loadQuizFor(snapCourse, snapNode, loadSeq);
  }
}

function handleSelectView(view: LearnView): void {
  selectView(view, false);
}

function handleRetryLecture(): void {
  void loadLectureFor(courseId.value, nodeId.value, loadSeq);
}

function handleRetrySource(): void {
  if (loadedDocPageTarget !== null) {
    void loadDocPageFor(
      loadedDocPageTarget.docId,
      loadedDocPageTarget.page,
      loadedDocPageTarget.blocks,
      loadedDocPageTarget.courseId,
      loadSeq,
    );
    return;
  }
  if (currentNode.value !== null) {
    void loadDocPageFor(
      currentNode.value.pageSpan.docId,
      currentNode.value.pageSpan.from,
      currentNode.value.evidence[0]?.blocks ?? [],
      courseId.value,
      loadSeq,
    );
  }
}

function handleRetryQuiz(): void {
  void loadQuizFor(courseId.value, nodeId.value, loadSeq);
}

function handleSelectSection(sectionId: string): void {
  clearScrollSaveTimer();
  userInteractedOnNode = true;
  progressDirtyOnNode = true;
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
  if (scrollTop !== restoredScrollTop) {
    userInteractedOnNode = true;
    progressDirtyOnNode = true;
  }
  // 联动左侧大纲高亮当前最接近视口顶部的段落；滚到底部时高亮末段
  if (
    outlineItems.value.length > 0 &&
    scroller.scrollHeight > scroller.clientHeight &&
    scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2
  ) {
    activeSectionId.value = outlineItems.value[outlineItems.value.length - 1]!.id;
  } else {
    for (const item of [...outlineItems.value].reverse()) {
      const el = document.getElementById(item.id);
      if (el !== null && el.offsetTop - 40 <= scrollTop) {
        activeSectionId.value = item.id;
        break;
      }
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
  progressDirtyOnNode = true;
  audioMs.value = ms;
  void persistProgress(courseId.value, nodeId.value, { audioMs: ms });
}

async function handleRequestGenerateAudio(requestedVoiceId: string): Promise<void> {
  if (audioGenerating.value) return;
  const targetCourseId = courseId.value;
  const targetNodeId = nodeId.value;
  audioGenerateError.value = '';
  audioGenerating.value = true;
  learnStore.clearAudioMissing(targetCourseId, targetNodeId);
  try {
    const res = await getApiClient().generateAudio(
      targetCourseId,
      targetNodeId,
      { voiceProfileId: requestedVoiceId },
      { silentError: true },
    );
    if (targetCourseId !== courseId.value || targetNodeId !== nodeId.value) return;
    audioStatus.value = 'pending';
    audioMeta.value = {
      ...(audioMeta.value ?? {}),
      status: 'queued',
      jobId: res.jobId,
    };
    scheduleAudioPoll(targetCourseId, targetNodeId, 0);
  } catch (error) {
    if (targetCourseId !== courseId.value || targetNodeId !== nodeId.value) return;
    audioGenerating.value = false;
    if (error instanceof ApiError && error.code === 'TTS_BUDGET_EXCEEDED') {
      audioGenerateError.value = formatQuotaExceededMessage(error.details);
    } else {
      audioGenerateError.value = errorMessage(error);
    }
  }
}

function handleAudioPlayStarted(): void {
  queueLearningEvent('audio_play', courseId.value, nodeId.value, 'listen');
}

function handleAudioHeard(): void {
  // §4.8：听完 ≥90% 仅记 audio_end 学习事件作推荐信号，不直接修改 nodeStates[nodeId].p
  queueLearningEvent('audio_end', courseId.value, nodeId.value, 'listen');
  void flushPendingEvents();
}

function handleLocateEvidence(ev: Evidence): void {
  selectView('source', true);
  void loadDocPageFor(ev.docId, ev.page, ev.blocks, courseId.value, loadSeq);
  drawerEvidence.value = ev;
  drawerOpen.value = true;
}

function handleOpenEvidenceDrawer(): void {
  const ev = drawerEvidence.value ?? evidenceList.value[0] ?? null;
  if (ev === null) return;
  drawerEvidence.value = ev;
  drawerOpen.value = true;
}

function handleDrawerStateUpdated(nextState: UserStudyState): void {
  state.value = nextState;
}

function handleDrawerPlanUpdated(nextPlan: ReturnType<typeof usePlanStore>['plan']): void {
  if (nextPlan === null) return;
  planStore.setPlan(nextPlan);
  learnStore.setPlanCourseId(courseId.value);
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
    const params = paramsFromState(state.value);
    const outcome = computeCompleteMastery(
      state.value,
      nodeId.value,
      params,
      new Date().toISOString(),
    );
    const nextNodeState = outcome.updatedState.nodeStates[nodeId.value]!;
    const updated = await getApiClient().saveState(courseId.value, {
      done: outcome.updatedState.done,
      nodeStates: {
        ...state.value.nodeStates,
        [nodeId.value]: nextNodeState,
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
  // 若当前节点无未落盘进度变更且服务端已有记录，跳过多余 POST /state
  if (!progressDirtyOnNode && saved !== undefined) return;
  await persistProgress(targetCourseId, targetNodeId);
}

async function handleInlineCompleted(payload: {
  correctCount: number;
  totalCount: number;
}): Promise<void> {
  if (state.value === null || busy.value) return;
  busy.value = true;
  try {
    const params = paramsFromState(state.value);
    const outcome = computeInlineMastery(
      state.value,
      nodeId.value,
      payload.correctCount,
      payload.totalCount,
      params,
      new Date().toISOString(),
    );
    const nextNodeState = outcome.updatedState.nodeStates[nodeId.value]!;
    const saved = await getApiClient().saveState(courseId.value, {
      nodeStates: { [nodeId.value]: nextNodeState },
    });
    state.value = saved;
    inlineSummary.value = {
      correctCount: payload.correctCount,
      totalCount: payload.totalCount,
      accuracy: outcome.accuracy,
      previousP: outcome.previousP,
      nextP: outcome.nextP,
    };
    queueLearningEvent('practice', courseId.value, nodeId.value, 'practice');
    ui.pushToast('已更新随堂练习掌握度', 'success');
  } catch (error) {
    ui.pushToast(errorMessage(error), 'error');
  } finally {
    busy.value = false;
  }
}

async function handleSelfcheckCompleted(payload: { passed: boolean }): Promise<void> {
  if (state.value === null || busy.value) return;
  busy.value = true;
  try {
    const params = paramsFromState(state.value);
    const outcome = computeSelfcheckMastery(
      state.value,
      nodeId.value,
      payload.passed,
      params,
      new Date().toISOString(),
    );
    if (payload.passed) {
      const nextNodeState = outcome.updatedState.nodeStates[nodeId.value]!;
      const saved = await getApiClient().saveState(courseId.value, {
        nodeStates: { [nodeId.value]: nextNodeState },
      });
      state.value = saved;
      selfcheckSummary.value = {
        passed: true,
        previousP: outcome.previousP,
        nextP: outcome.nextP,
        replanned: false,
      };
      queueLearningEvent('practice', courseId.value, nodeId.value, 'practice');
      ui.pushToast('自检通过，掌握度已提升', 'success');
    } else {
      // 自检失败须移除 done：POST /state 的 done 为并集不删元素，故走 POST /plan 全量写回 state + addSelfcheckFailed
      const previousTasks =
        learnStore.planCourseId === courseId.value ? (planStore.plan?.tasks ?? null) : null;
      const updatedPlan = await getApiClient().createPlan(courseId.value, {
        state: outcome.updatedState,
        params,
        addSelfcheckFailed: [nodeId.value],
      });
      state.value = outcome.updatedState;
      if (previousTasks !== null) {
        planStore.setLastDiff(courseId.value, diffPlans(previousTasks, updatedPlan.tasks));
      }
      planStore.setPlan(updatedPlan);
      learnStore.setPlanCourseId(courseId.value);
      selfcheckSummary.value = {
        passed: false,
        previousP: outcome.previousP,
        nextP: outcome.nextP,
        replanned: true,
      };
      queueLearningEvent('practice', courseId.value, nodeId.value, 'practice');
      ui.pushToast('自检未通过，已移出已完成并触发重排', 'info');
    }
  } catch (error) {
    ui.pushToast(errorMessage(error), 'error');
  } finally {
    busy.value = false;
  }
}

function clearDiagramWatch(): void {
  diagramWatchSeq += 1;
  if (diagramSseSub !== null) {
    diagramSseSub.close();
    diagramSseSub = null;
  }
  if (diagramPollTimer !== null) {
    clearTimeout(diagramPollTimer);
    diagramPollTimer = null;
  }
}

function applyDiagramReady(
  targetCourseId: string,
  targetNodeId: string,
  res: {
    spec: DiagramSpec;
    seq: number;
    svgUrl: string | null;
    anchorHits: number | null;
    anchorTotal: number | null;
  },
): void {
  diagramSpec.value = res.spec;
  diagramSeq.value = res.seq;
  diagramAnchorHits.value = res.anchorHits;
  diagramAnchorTotal.value = res.anchorTotal;
  diagramStatus.value = 'ready';
  diagramVariantBusy.value = false;
  diagramStore.setEntry(targetCourseId, targetNodeId, {
    spec: res.spec,
    seq: res.seq,
    svgUrl: res.svgUrl,
    anchorHits: res.anchorHits,
    anchorTotal: res.anchorTotal,
  });
  learnStore.clearDiagramMissing(targetCourseId, targetNodeId);
}

async function refreshDiagramFor(
  targetCourseId: string,
  targetNodeId: string,
  watchSeq: number,
  expectedSeq?: number,
): Promise<boolean> {
  const res = await getApiClient().getDiagram(targetCourseId, targetNodeId, expectedSeq);
  if (watchSeq !== diagramWatchSeq || targetCourseId !== courseId.value || targetNodeId !== nodeId.value) {
    return true;
  }
  if (res.status === 'ready') {
    applyDiagramReady(targetCourseId, targetNodeId, res);
    clearDiagramWatch();
    return true;
  }
  if (res.status === 'missing') {
    diagramStatus.value = 'missing';
    diagramVariantBusy.value = false;
    learnStore.markDiagramMissing(targetCourseId, targetNodeId);
    clearDiagramWatch();
    return true;
  }
  if (res.status === 'error') {
    diagramStatus.value = 'error';
    diagramVariantBusy.value = false;
    clearDiagramWatch();
    return true;
  }
  return false;
}

function watchDiagramJob(
  targetCourseId: string,
  targetNodeId: string,
  jobId?: string,
  expectedSeq?: number,
): void {
  clearDiagramWatch();
  const mySeq = diagramWatchSeq;

  const schedulePoll = (delayMs: number): void => {
    diagramPollTimer = setTimeout(async () => {
      diagramPollTimer = null;
      if (mySeq !== diagramWatchSeq) return;
      const done = await refreshDiagramFor(targetCourseId, targetNodeId, mySeq, expectedSeq);
      if (!done && mySeq === diagramWatchSeq) schedulePoll(1500);
    }, delayMs);
  };

  if (jobId !== undefined && jobId !== '') {
    diagramSseSub = getApiClient().subscribeJobEvents(jobId, {
      onEvent: (event) => {
        if (mySeq !== diagramWatchSeq) return;
        let data: Record<string, unknown> | null = null;
        try {
          const parsed: unknown = JSON.parse(event.data);
          if (typeof parsed === 'object' && parsed !== null) {
            data = parsed as Record<string, unknown>;
          }
        } catch {
          return;
        }
        if (
          (event.event === 'asset_ready' || event.event === 'asset_failed') &&
          data?.['kind'] === 'diagram' &&
          data?.['nodeId'] === targetNodeId
        ) {
          void refreshDiagramFor(targetCourseId, targetNodeId, mySeq, expectedSeq);
        }
      },
      onStatusChange: (status) => {
        if (mySeq === diagramWatchSeq && status === 'closed' && diagramPollTimer === null) {
          schedulePoll(1500);
        }
      },
    });
    return;
  }

  schedulePoll(1200);
}

function prefetchQueuedDiagrams(targetCourseId: string, currentNodeId: string): void {
  const queue = planStore.plan?.design.diagramQueue ?? [];
  const idx = queue.indexOf(currentNodeId);
  if (idx < 0) return;
  const nextIds = queue.slice(idx + 1, idx + 3);
  for (const nextId of nextIds) {
    if (diagramStore.getEntry(targetCourseId, nextId) !== null || learnStore.isDiagramMissing(targetCourseId, nextId)) {
      continue;
    }
    void getApiClient()
      .getDiagram(targetCourseId, nextId)
      .then((res) => {
        if (res.status === 'ready') {
          diagramStore.setEntry(targetCourseId, nextId, {
            spec: res.spec,
            seq: res.seq,
            svgUrl: res.svgUrl,
            anchorHits: res.anchorHits,
            anchorTotal: res.anchorTotal,
          });
          learnStore.clearDiagramMissing(targetCourseId, nextId);
        } else if (res.status === 'missing') {
          learnStore.markDiagramMissing(targetCourseId, nextId);
        }
      })
      .catch(() => {
        // 预取静默失败不干扰当前节点
      });
  }
}

async function handleRequestGenerateDiagram(): Promise<void> {
  const targetCourseId = courseId.value;
  const targetNodeId = nodeId.value;
  diagramVariantError.value = '';
  diagramStatus.value = 'pending';
  try {
    const res = await getApiClient().requestDiagram(targetCourseId, targetNodeId);
    if (res.reused) {
      await refreshDiagramFor(targetCourseId, targetNodeId, diagramWatchSeq, res.seq);
    } else {
      watchDiagramJob(targetCourseId, targetNodeId, res.jobId, res.seq);
    }
  } catch (error) {
    diagramStatus.value = 'error';
    ui.pushToast(errorMessage(error), 'error');
  }
}

async function handleRequestDiagramVariant(): Promise<void> {
  const targetCourseId = courseId.value;
  const targetNodeId = nodeId.value;
  if (diagramVariantBusy.value) return;
  diagramVariantBusy.value = true;
  diagramVariantError.value = '';
  try {
    const res = await getApiClient().requestDiagram(targetCourseId, targetNodeId, { variant: true });
    watchDiagramJob(targetCourseId, targetNodeId, res.jobId, res.seq);
  } catch (error) {
    diagramVariantBusy.value = false;
    diagramVariantError.value = errorMessage(error);
  }
}

function handleRetryDiagram(): void {
  const targetCourseId = courseId.value;
  const targetNodeId = nodeId.value;
  diagramStatus.value = 'loading';
  void getApiClient()
    .getDiagram(targetCourseId, targetNodeId)
    .then((res) => {
      if (targetCourseId !== courseId.value || targetNodeId !== nodeId.value) return;
      if (res.status === 'ready') {
        applyDiagramReady(targetCourseId, targetNodeId, res);
      } else if (res.status === 'pending') {
        diagramStatus.value = 'pending';
        watchDiagramJob(targetCourseId, targetNodeId, res.jobId);
      } else {
        diagramStatus.value = res.status;
      }
    });
}

function handleOpenDiagramEvidence(ev: Evidence): void {
  drawerEvidence.value = ev;
  drawerOpen.value = true;
}

const fetchDiagramSvg = computed(() => {
  const cId = courseId.value;
  const nId = nodeId.value;
  const s = diagramSeq.value;
  const entry = diagramStore.getEntry(cId, nId);
  if (entry?.svgUrl === null || entry === null) return null;
  return () => getApiClient().getDiagramSvg(cId, nId, s);
});

function handleSelfcheckSkipped(): void {
  selfcheckSummary.value = null;
}

async function navigateNode(targetId: string | null): Promise<void> {
  if (targetId === null) return;
  const fromCourse = courseId.value;
  const fromNode = nodeId.value;
  persistedBeforeRouteKey = `${fromCourse}::${fromNode}`;
  await persistCurrentIfDirty(fromCourse, fromNode);
  try {
    await router.push(`/c/${encodeURIComponent(fromCourse)}/learn/${encodeURIComponent(targetId)}`);
  } catch (error) {
    persistedBeforeRouteKey = null;
    throw error;
  }
  if (courseId.value === fromCourse && nodeId.value === fromNode) {
    persistedBeforeRouteKey = null;
  }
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
  const prevKey =
    prevCourse !== undefined && prevNode !== undefined ? `${prevCourse}::${prevNode}` : null;
  if (prevKey !== null && prevKey === persistedBeforeRouteKey) {
    persistedBeforeRouteKey = null;
  } else if (
    prevCourse !== undefined &&
    prevNode !== undefined &&
    (prevCourse !== nextCourse || prevNode !== nextNode)
  ) {
    void persistCurrentIfDirty(prevCourse, prevNode);
    if (prevCourse !== nextCourse) void flushPendingEvents();
  }
  elapsedSeconds.value = 0;
  void loadNode(nextCourse, nextNode);
});

function handlePageHide(): void {
  if (viewSaveTimer === null && scrollSaveTimer === null) return;
  clearScrollSaveTimer();
  void persistProgress(courseId.value, nodeId.value, undefined, { keepalive: true });
}

onMounted(() => {
  elapsedTimer = setInterval(() => {
    elapsedSeconds.value += 1;
  }, 1000);
  window.addEventListener('pagehide', handlePageHide);
  void loadNode(courseId.value, nodeId.value);
});

onBeforeUnmount(() => {
  window.removeEventListener('pagehide', handlePageHide);
  clearScrollSaveTimer();
  clearAudioPoll();
  clearDiagramWatch();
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
              :lecture-error="lectureError"
              :lecture-generated-at="lectureGeneratedAt"
              :audio-asset="audioAsset"
              :audio-status="audioStatus"
              :audio-meta="audioMeta"
              :audio-ms="audioMs"
              :voice-profile-id="voiceProfileId"
              :audio-generate-error="audioGenerateError"
              :audio-generating="audioGenerating"
              :diagram-spec="diagramSpec"
              :diagram-status="diagramStatus"
              :diagram-seq="diagramSeq"
              :diagram-anchor-hits="diagramAnchorHits"
              :diagram-anchor-total="diagramAnchorTotal"
              :diagram-variant-busy="diagramVariantBusy"
              :diagram-variant-error="diagramVariantError"
              :fetch-diagram-svg="fetchDiagramSvg"
              :doc-page="docPage"
              :doc-page-status="docPageStatus"
              :doc-page-error="docPageError"
              :highlighted-blocks="highlightedBlocks"
              :quiz-items="quizItems"
              :quiz-error="quizError"
              :inline-summary="inlineSummary"
              :selfcheck-summary="selfcheckSummary"
              :is-done="isDone"
              :busy="busy"
              @locate-evidence="handleLocateEvidence"
              @open-evidence-drawer="handleOpenEvidenceDrawer"
              @open-diagram-evidence="handleOpenDiagramEvidence"
              @request-generate-diagram="handleRequestGenerateDiagram"
              @request-diagram-variant="handleRequestDiagramVariant"
              @retry-diagram="handleRetryDiagram"
              @update-audio-ms="handleUpdateAudioMs"
              @request-generate-audio="handleRequestGenerateAudio"
              @audio-play-started="handleAudioPlayStarted"
              @audio-heard="handleAudioHeard"
              @switch-view="handleSelectView"
              @retry-lecture="handleRetryLecture"
              @retry-source="handleRetrySource"
              @retry-quiz="handleRetryQuiz"
              @inline-completed="handleInlineCompleted"
              @reset-inline="inlineSummary = null"
              @selfcheck-completed="handleSelfcheckCompleted"
              @selfcheck-skipped="handleSelfcheckSkipped"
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
            @open-evidence-drawer="handleOpenEvidenceDrawer"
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
      <EvidenceDrawer
        :open="drawerOpen"
        :course-id="courseId"
        :node="currentNode"
        :graph="graph"
        :state="state"
        :plan="planStore.plan"
        :evidence="drawerEvidence"
        @close="drawerOpen = false"
        @select-evidence="drawerEvidence = $event"
        @state-updated="handleDrawerStateUpdated"
        @plan-updated="handleDrawerPlanUpdated"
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
  flex: 1;
  min-height: 500px;
  max-height: calc(100vh - 200px);
  padding-right: 4px;
  padding-bottom: 16px;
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
