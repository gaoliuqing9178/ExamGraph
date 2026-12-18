import { vi } from 'vitest';
import type { UserStudyState } from '@examgraph/schema';

import type { ApiClient, StatePatch } from '../api/client.js';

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
    getState: vi.fn(async (courseId: string) => emptyStudyState(courseId)),
    saveState: vi.fn(async (courseId: string, patch: StatePatch) =>
      applyStatePatch(emptyStudyState(courseId), patch),
    ),
    subscribeJobEvents: vi.fn(),
    ...overrides,
  };
}
