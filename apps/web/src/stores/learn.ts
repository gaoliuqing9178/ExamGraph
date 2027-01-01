/** WEB-07/WEB-12 学习页会话状态：记住本会话内手动切换的视图、栏宽与按节点隔离的 404 媒体缓存。 */
import type { DocPage, LearnView } from '@examgraph/schema';
import { defineStore } from 'pinia';
import { ref } from 'vue';

import type { QuizQuestionProjection, DocumentPdfInfo } from '../api/client.js';
import { DEFAULT_LEFT_WIDTH, DEFAULT_RIGHT_WIDTH, clampPaneWidth } from '../lib/learn.js';

function sessionKey(courseId: string, nodeId: string): string {
  return `${courseId}::${nodeId}`;
}

function pageKey(courseId: string, docId: string, page: number): string {
  return `${courseId}::${docId}::${page}`;
}

export const useLearnStore = defineStore('learn', () => {
  const sessionViews = ref<Record<string, LearnView>>({});
  const leftWidth = ref(DEFAULT_LEFT_WIDTH);
  const rightWidth = ref(DEFAULT_RIGHT_WIDTH);

  // 会话缓存：音频/图表 404 按 courseId+nodeId 隔离，支持部分节点有资产（WEB-12/13）
  const planCourseId = ref<string | null>(null);
  const docPages = ref<Record<string, DocPage>>({});
  const pdfInfoCache = ref<Record<string, { data: DocumentPdfInfo; expiresAt: number }>>({});
  const quizByNode = ref<Record<string, QuizQuestionProjection[]>>({});
  const audioMissingNodes = ref<Record<string, true>>({});
  const diagramMissingNodes = ref<Record<string, true>>({});
  const prefetchedLecturesCourses = ref<Record<string, true>>({});
  const prefetchedDocPagesCourses = ref<Record<string, true>>({});

  function setSessionView(courseId: string, nodeId: string, view: LearnView): void {
    sessionViews.value = {
      ...sessionViews.value,
      [sessionKey(courseId, nodeId)]: view,
    };
  }

  function getSessionView(courseId: string, nodeId: string): LearnView | null {
    return sessionViews.value[sessionKey(courseId, nodeId)] ?? null;
  }

  function setLeftWidth(width: number): void {
    leftWidth.value = clampPaneWidth(width);
  }

  function setRightWidth(width: number): void {
    rightWidth.value = clampPaneWidth(width);
  }

  function setPlanCourseId(courseId: string | null): void {
    planCourseId.value = courseId;
  }

  function cacheDocPage(courseId: string, docId: string, page: number, data: DocPage): void {
    docPages.value = { ...docPages.value, [pageKey(courseId, docId, page)]: data };
  }

  function getCachedDocPage(courseId: string, docId: string, page: number): DocPage | null {
    return docPages.value[pageKey(courseId, docId, page)] ?? null;
  }

  function cachePdfInfo(courseId: string, docId: string, data: DocumentPdfInfo, ttlMs = 240_000): void {
    pdfInfoCache.value = {
      ...pdfInfoCache.value,
      [sessionKey(courseId, docId)]: { data, expiresAt: Date.now() + ttlMs },
    };
  }

  function getCachedPdfInfo(courseId: string, docId: string): DocumentPdfInfo | null {
    const entry = pdfInfoCache.value[sessionKey(courseId, docId)];
    if (entry === undefined) return null;
    if (entry.expiresAt <= Date.now()) return null;
    return entry.data;
  }

  function cacheQuiz(courseId: string, nodeId: string, items: QuizQuestionProjection[]): void {
    quizByNode.value = { ...quizByNode.value, [sessionKey(courseId, nodeId)]: items };
  }

  function getCachedQuiz(courseId: string, nodeId: string): QuizQuestionProjection[] | null {
    return quizByNode.value[sessionKey(courseId, nodeId)] ?? null;
  }

  function markAudioMissing(courseId: string, nodeId: string): void {
    audioMissingNodes.value = { ...audioMissingNodes.value, [sessionKey(courseId, nodeId)]: true };
  }

  function isAudioMissing(courseId: string, nodeId: string): boolean {
    return audioMissingNodes.value[sessionKey(courseId, nodeId)] === true;
  }

  function clearAudioMissing(courseId: string, nodeId: string): void {
    const key = sessionKey(courseId, nodeId);
    if (audioMissingNodes.value[key] === undefined) return;
    const next = { ...audioMissingNodes.value };
    delete next[key];
    audioMissingNodes.value = next;
  }

  function markDiagramMissing(courseId: string, nodeId: string): void {
    diagramMissingNodes.value = { ...diagramMissingNodes.value, [sessionKey(courseId, nodeId)]: true };
  }

  function isDiagramMissing(courseId: string, nodeId: string): boolean {
    return diagramMissingNodes.value[sessionKey(courseId, nodeId)] === true;
  }

  function clearDiagramMissing(courseId: string, nodeId: string): void {
    const key = sessionKey(courseId, nodeId);
    if (diagramMissingNodes.value[key] === undefined) return;
    const next = { ...diagramMissingNodes.value };
    delete next[key];
    diagramMissingNodes.value = next;
  }

  function markLecturesPrefetched(courseId: string): void {
    prefetchedLecturesCourses.value = { ...prefetchedLecturesCourses.value, [courseId]: true };
  }

  function markDocPagesPrefetched(courseId: string): void {
    prefetchedDocPagesCourses.value = { ...prefetchedDocPagesCourses.value, [courseId]: true };
  }

  return {
    sessionViews,
    leftWidth,
    rightWidth,
    planCourseId,
    docPages,
    quizByNode,
    audioMissingNodes,
    diagramMissingNodes,
    prefetchedLecturesCourses,
    prefetchedDocPagesCourses,
    setSessionView,
    getSessionView,
    setLeftWidth,
    setRightWidth,
    setPlanCourseId,
    cacheDocPage,
    getCachedDocPage,
    cachePdfInfo,
    getCachedPdfInfo,
    cacheQuiz,
    getCachedQuiz,
    markAudioMissing,
    isAudioMissing,
    clearAudioMissing,
    markDiagramMissing,
    isDiagramMissing,
    clearDiagramMissing,
    markLecturesPrefetched,
    markDocPagesPrefetched,
  };
});
