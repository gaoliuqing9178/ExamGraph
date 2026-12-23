/** WEB-07 学习页会话状态：记住本会话内手动切换的视图（AC4）、栏宽与课程级缓存标记。 */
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

  // 课程级会话缓存，避免快速切换节点时重复触发 404/限流（60 req/min）
  const planCourseId = ref<string | null>(null);
  const docPages = ref<Record<string, DocPage>>({});
  const pdfInfoCache = ref<Record<string, { data: DocumentPdfInfo; expiresAt: number }>>({});
  const quizByNode = ref<Record<string, QuizQuestionProjection[]>>({});
  const audioMissingCourses = ref<Record<string, true>>({});
  const diagramMissingCourses = ref<Record<string, true>>({});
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

  function markAudioMissing(courseId: string): void {
    audioMissingCourses.value = { ...audioMissingCourses.value, [courseId]: true };
  }

  function markDiagramMissing(courseId: string): void {
    diagramMissingCourses.value = { ...diagramMissingCourses.value, [courseId]: true };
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
    audioMissingCourses,
    diagramMissingCourses,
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
    markDiagramMissing,
    markLecturesPrefetched,
    markDocPagesPrefetched,
  };
});
