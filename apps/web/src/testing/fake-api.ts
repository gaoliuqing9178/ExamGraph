import { vi } from 'vitest';
import type { CourseGraph, Plan, UserStudyState } from '@examgraph/schema';

import type { ApiClient, PlanRequest, StatePatch } from '../api/client.js';

export function emptyStudyState(courseId: string): UserStudyState {
  return {
    schemaVersion: 2,
    courseId,
    target: 80,
    dailyBudget: [],
    nodeStates: {},
    done: [],
    edits: { edges: {}, addedEdges: [], nodes: {}, forcedInclude: [], diagramOverride: {} },
    params: {},
    progress: {},
  };
}

export function applyStatePatch(prev: UserStudyState, patch: StatePatch): UserStudyState {
  const merged: Record<string, unknown> = {
    ...prev,
    ...(patch.target === undefined ? {} : { target: patch.target }),
    ...(patch.dailyBudget === undefined ? {} : { dailyBudget: patch.dailyBudget }),
    ...(patch.nodeStates === undefined ? {} : { nodeStates: patch.nodeStates }),
    ...(patch.done === undefined ? {} : { done: patch.done }),
    ...(patch.edits === undefined ? {} : { edits: { ...prev.edits, ...patch.edits } }),
    ...(patch.params === undefined ? {} : { params: { ...prev.params, ...patch.params } }),
    ...(patch.progress === undefined ? {} : { progress: patch.progress }),
  };
  if (patch.examDate === null) delete merged['examDate'];
  else if (patch.examDate !== undefined) merged['examDate'] = patch.examDate;
  if (patch.scopeText === null) delete merged['scopeText'];
  else if (patch.scopeText !== undefined) merged['scopeText'] = patch.scopeText;
  return merged as unknown as UserStudyState;
}

export function emptyCourseGraph(courseId: string): CourseGraph {
  return {
    schemaVersion: 2,
    courseId,
    name: '测试课程',
    license: 'test',
    docs: [],
    chapters: [],
    nodes: [],
    edges: [],
    exams: [],
    scope: [],
    homework: [],
    signalSummary: { examCount: 0, hasScope: false, hasHomework: false, overallConfidence: 'low' },
  };
}

export function emptyPlan(): Plan {
  return {
    tasks: [],
    sprint: [],
    defer: [],
    expected: { before: 0, after: 0, target: 80, threshold: 80, feasible: false },
    warnings: [],
    design: {
      judgments: [],
      diagramQueue: [],
      audioQueue: [],
      summary: { totalNodes: 0, diagramRequired: 0, listenFirst: 0 },
    },
  };
}

export function createFakeApi(overrides: Partial<ApiClient> = {}): ApiClient {
  return {
    baseUrl: '/api/v1',
    get: vi.fn(),
    post: vi.fn(),
    health: vi.fn(async () => ({ status: 'ok', version: 'test' })),
    listCourses: vi.fn(async () => ({ courses: [] })),
    createCourse: vi.fn(async () => ({ courseId: 'c_1' })),
    ingestCourse: vi.fn(async () => ({ jobId: 'j_1' })),
    uploadDocument: vi.fn(async () => ({ docId: 'd_1' })),
    getGraph: vi.fn(async (courseId: string) => emptyCourseGraph(courseId)),
    getLectures: vi.fn(async () => ({ lectures: [], generatedAtByNode: {} })),
    getLecture: vi.fn(async () => ({ status: 'pending' as const })),
    getDocPage: vi.fn(async (_courseId: string, docId: string, page: number) => ({
      docId,
      page,
      kind: 'pptx' as const,
      width: 1280,
      height: 720,
      hasTextLayer: true,
      blocks: [],
    })),
    getDocPages: vi.fn(async () => []),
    getDocumentPdfInfo: vi.fn(async (_courseId: string, docId: string) => ({
      docId,
      kind: 'pptx' as const,
      pages: 1,
      pdfUrl: null,
      hasBitmaps: false,
      layoutMismatch: false,
      scanned: false,
      diagnostics: [],
      pageMap: { kind: 'unknown' as const, visiblePages: 1, pdfPages: 0, reason: 'mock' },
    })),
    getAudio: vi.fn(async () => ({ status: 'missing' as const })),
    generateAudio: vi.fn(async () => ({ jobId: 'j_audio_1' })),
    fetchAuthenticatedBlob: vi.fn(async () => ({
      blob: new Blob(['mock'], { type: 'application/octet-stream' }),
      contentType: 'application/octet-stream',
    })),
    getDiagram: vi.fn(async () => ({ status: 'missing' as const })),
    requestDiagram: vi.fn(async () => ({ jobId: 'j_diag_1', seq: 0, reused: false })),
    getDiagramSvg: vi.fn(async () => '<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
    postEvents: vi.fn(async () => undefined),
    getQuiz: vi.fn(async () => []),
    grade: vi.fn(async () => ({ correct: true, explanation: '解析' })),
    getState: vi.fn(async (courseId: string) => emptyStudyState(courseId)),
    saveState: vi.fn(async (courseId: string, patch: StatePatch) =>
      applyStatePatch(emptyStudyState(courseId), patch),
    ),
    createPlan: vi.fn(async (_courseId: string, _request: PlanRequest) => emptyPlan()),
    dryRunPlan: vi.fn(async (_courseId: string) => ({ ...emptyPlan(), dryRun: true as const })),
    exportAll: vi.fn(async () => ({
      blob: new Blob(['zip'], { type: 'application/zip' }),
      contentType: 'application/zip',
      filename: 'examgraph-export.zip',
    })),
    deleteCourse: vi.fn(async () => undefined),
    verifyCourseDeletion: vi.fn(async (courseId: string) => ({
      courseId,
      status: 'purged' as const,
      allClear: true,
      residuals: {},
      sharedAudioPreserved: 0,
    })),
    subscribeJobEvents: vi.fn(),
    ...overrides,
  };
}
