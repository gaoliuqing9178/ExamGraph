import type {
  CourseGraph,
  Evidence,
  Plan,
  PlanParams,
  QuizOption,
  QuizQType,
  QuizTrustTier,
  QuizUsage,
  UserStudyState,
} from '@examgraph/schema';

import { getOrCreateSubject } from '../settings.js';
import type { UploadFileKind } from '../lib/uploads.js';
import { ApiError, isAbortError } from './errors.js';
import { subscribeSse, type SseSubscribeOptions, type SseSubscription } from './sse.js';

export interface CourseSummary {
  id: string;
  name: string;
  status: string;
  createdAt: string;
}

export interface CourseListResponse {
  courses: CourseSummary[];
}

export interface CreateCourseRequest {
  name: string;
  licenseAck: true;
}

export interface CreateCourseResponse {
  courseId: string;
}

export interface IngestRequest {
  examsText?: string;
  scopeText?: string;
  homeworkText?: string;
}

export interface IngestResponse {
  jobId: string;
}

export interface UploadDocumentResponse {
  docId: string;
  uploadUrl?: string;
}

export interface UploadOptions {
  onProgress?: (ratio: number) => void;
  signal?: AbortSignal;
}

/** WEB-05：`GET /courses/:id/quiz` 的答前投影（不含 answerKey/explanation/numericTolerance） */
export interface QuizQuestionProjection {
  id: string;
  courseId: string;
  chapterId: string;
  nodeId: string;
  qtype: QuizQType;
  stem: string;
  options?: QuizOption[];
  evidence: Evidence[];
  trustTier: QuizTrustTier;
  usage: QuizUsage;
}

export interface QuizQuery {
  usage?: QuizUsage;
  chapter?: string;
  nodeId?: string;
}

export interface GradeResponse {
  correct: boolean;
  explanation: string;
}

/** `POST /courses/:id/state` 增量补丁（D4 裁决：examDate/scopeText 传 null 清除） */
export interface StatePatch {
  target?: 60 | 80 | 90;
  dailyBudget?: { date: string; minutes: number }[];
  examDate?: string | null;
  scopeText?: string | null;
  nodeStates?: UserStudyState['nodeStates'];
  done?: string[];
  edits?: Partial<UserStudyState['edits']>;
  params?: UserStudyState['params'];
  progress?: UserStudyState['progress'];
}

/** WEB-06：`POST /courses/:id/plan` 请求体（§7.1 / API-03）。 */
export interface PlanRequest {
  state: UserStudyState;
  params: PlanParams;
}

/** WEB-14：`POST /courses/:id/plan/dry-run` 请求体（API-03 公开契约）。 */
export interface PlanDryRunRequest {
  edit: Partial<UserStudyState['edits']>;
  state?: UserStudyState;
  params?: PlanParams;
}

export interface PlanDryRunResponse extends Plan {
  dryRun: true;
}

export interface ApiRequestOptions {
  /** 跳过全局 onError toast（由调用方自行展示更具体的错误提示） */
  silentError?: boolean;
}

export interface ApiClientOptions {
  /** 默认 '/api/v1'；可传绝对地址 */
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  /** 统一错误出口（页面层接 UI toast） */
  onError?: (error: ApiError) => void;
  /** Bearer subject 提供方；默认读取本地 settings */
  getAuthToken?: () => string | null;
  /** 测试可注入 XHR 实现，默认使用浏览器 XMLHttpRequest（需真实上传进度） */
  createXhr?: () => XMLHttpRequest;
}

export interface HealthResponse {
  status: string;
  version: string;
}

export interface ApiClient {
  readonly baseUrl: string;
  get: <T>(path: string, init?: RequestInit) => Promise<T>;
  post: <T>(path: string, body: unknown, init?: RequestInit) => Promise<T>;
  health: () => Promise<HealthResponse>;
  listCourses: () => Promise<CourseListResponse>;
  createCourse: (body: CreateCourseRequest) => Promise<CreateCourseResponse>;
  ingestCourse: (courseId: string, payload: IngestRequest) => Promise<IngestResponse>;
  uploadDocument: (
    courseId: string,
    file: File,
    kind: UploadFileKind,
    options?: UploadOptions,
  ) => Promise<UploadDocumentResponse>;
  getGraph: (courseId: string) => Promise<CourseGraph>;
  getQuiz: (courseId: string, query?: QuizQuery) => Promise<QuizQuestionProjection[]>;
  grade: (itemId: string, answer: string) => Promise<GradeResponse>;
  getState: (courseId: string) => Promise<UserStudyState>;
  saveState: (courseId: string, patch: StatePatch) => Promise<UserStudyState>;
  createPlan: (courseId: string, request: PlanRequest) => Promise<Plan>;
  dryRunPlan: (
    courseId: string,
    request: PlanDryRunRequest,
    options?: ApiRequestOptions,
  ) => Promise<PlanDryRunResponse>;
  subscribeJobEvents: (jobId: string, options: SseSubscribeOptions) => SseSubscription;
}

function joinUrl(baseUrl: string, path: string): string {
  if (/^https?:\/\//u.test(path)) return path;
  const base = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl;
  const suffix = path.startsWith('/') ? path : `/${path}`;
  return `${base}${suffix}`;
}

interface ParsedErrorBody {
  message?: string;
  code?: string;
  details?: unknown;
}

function parseErrorBody(body: string | null): ParsedErrorBody {
  if (body === null || body.trim() === '') return {};
  try {
    const parsed: unknown = JSON.parse(body);
    if (parsed === null || typeof parsed !== 'object') return {};
    const error = (parsed as Record<string, unknown>)['error'];
    if (error === null || typeof error !== 'object') return {};
    const record = error as Record<string, unknown>;
    const result: ParsedErrorBody = {};
    if (typeof record['message'] === 'string') result.message = record['message'];
    if (typeof record['code'] === 'string') result.code = record['code'];
    if ('details' in record) result.details = record['details'];
    return result;
  } catch {
    return {};
  }
}

function buildApiError(
  status: number,
  url: string,
  bodyText: string | null,
  onError?: (error: ApiError) => void,
): ApiError {
  const parsed = parseErrorBody(bodyText);
  const message =
    parsed.message === undefined
      ? `请求失败（${status}）：${url}`
      : `请求失败（${status}）：${parsed.message}`;
  const apiError = new ApiError(message, {
    status,
    url,
    ...(bodyText === null ? {} : { body: bodyText }),
    ...(parsed.code === undefined ? {} : { code: parsed.code }),
    ...(parsed.details === undefined ? {} : { details: parsed.details }),
  });
  onError?.(apiError);
  return apiError;
}

export function createApiClient(options: ApiClientOptions = {}): ApiClient {
  const baseUrl = options.baseUrl ?? '/api/v1';
  const fetchImpl = options.fetchImpl ?? fetch;
  const onError = options.onError;
  const getAuthToken = options.getAuthToken ?? (() => getOrCreateSubject());
  const createXhr = options.createXhr ?? (() => new XMLHttpRequest());

  const authToken = (): string | null => {
    try {
      return getAuthToken();
    } catch {
      return null;
    }
  };

  const authHeaders = (extra: Record<string, string> = {}): Record<string, string> => {
    const token = authToken();
    return token === null ? extra : { ...extra, Authorization: `Bearer ${token}` };
  };

  const requestUrl = async <T>(
    url: string,
    init: RequestInit = {},
    withAuth = true,
    silentError = false,
  ): Promise<T> => {
    const headers: Record<string, string> = {};
    if (init.headers !== undefined) {
      new Headers(init.headers).forEach((value, key) => {
        headers[key] = value;
      });
    }
    if (withAuth) {
      const token = authToken();
      if (token !== null) headers['Authorization'] = `Bearer ${token}`;
    }
    let response: Response;
    try {
      response = await fetchImpl(url, { ...init, headers });
    } catch (error) {
      if (isAbortError(error)) throw error;
      const apiError = new ApiError(`请求失败：${url}`, { status: 0, url, cause: error });
      if (!silentError) onError?.(apiError);
      throw apiError;
    }

    if (!response.ok) {
      let body: string | null;
      try {
        body = await response.text();
      } catch {
        body = null;
      }
      throw buildApiError(response.status, url, body, silentError ? undefined : onError);
    }

    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  };

  const request = <T>(path: string, init?: RequestInit, silentError = false): Promise<T> =>
    requestUrl<T>(joinUrl(baseUrl, path), init, true, silentError);

  const post = <T>(
    path: string,
    body: unknown,
    init?: RequestInit,
    silentError = false,
  ): Promise<T> =>
    request<T>(
      path,
      {
        ...init,
        method: 'POST',
        headers: {
          ...(init?.headers === undefined ? {} : Object.fromEntries(new Headers(init.headers))),
          'content-type': 'application/json',
        },
        body: JSON.stringify(body),
      },
      silentError,
    );

  const health = async (): Promise<HealthResponse> => {
    const origin = baseUrl.replace(/\/api\/v1\/?$/u, '');
    return requestUrl<HealthResponse>(`${origin}/health`, {}, false);
  };

  const listCourses = (): Promise<CourseListResponse> => request<CourseListResponse>('/courses');

  const createCourse = (body: CreateCourseRequest): Promise<CreateCourseResponse> =>
    post<CreateCourseResponse>('/courses', body);

  const ingestCourse = (courseId: string, payload: IngestRequest): Promise<IngestResponse> =>
    post<IngestResponse>(`/courses/${encodeURIComponent(courseId)}/ingest`, payload);

  const getState = (courseId: string): Promise<UserStudyState> =>
    request<UserStudyState>(`/courses/${encodeURIComponent(courseId)}/state`);

  const saveState = (courseId: string, patch: StatePatch): Promise<UserStudyState> =>
    post<UserStudyState>(`/courses/${encodeURIComponent(courseId)}/state`, patch);

  const createPlan = (courseId: string, request: PlanRequest): Promise<Plan> =>
    post<Plan>(`/courses/${encodeURIComponent(courseId)}/plan`, request);

  const dryRunPlan = (
    courseId: string,
    requestBody: PlanDryRunRequest,
    requestOptions?: ApiRequestOptions,
  ): Promise<PlanDryRunResponse> =>
    post<PlanDryRunResponse>(
      `/courses/${encodeURIComponent(courseId)}/plan/dry-run`,
      requestBody,
      undefined,
      requestOptions?.silentError === true,
    );

  const getGraph = (courseId: string): Promise<CourseGraph> =>
    request<CourseGraph>(`/courses/${encodeURIComponent(courseId)}/graph`);

  const getQuiz = (
    courseId: string,
    query: QuizQuery = {},
  ): Promise<QuizQuestionProjection[]> => {
    const params = new URLSearchParams();
    if (query.usage !== undefined) params.set('usage', query.usage);
    if (query.chapter !== undefined) params.set('chapter', query.chapter);
    if (query.nodeId !== undefined) params.set('nodeId', query.nodeId);
    const suffix = params.toString();
    return request<QuizQuestionProjection[]>(
      `/courses/${encodeURIComponent(courseId)}/quiz${suffix === '' ? '' : `?${suffix}`}`,
    );
  };

  const grade = (itemId: string, answer: string): Promise<GradeResponse> =>
    post<GradeResponse>('/grade', { itemId, answer });

  const uploadDocument = (
    courseId: string,
    file: File,
    kind: UploadFileKind,
    uploadOptions: UploadOptions = {},
  ): Promise<UploadDocumentResponse> =>
    new Promise<UploadDocumentResponse>((resolve, reject) => {
      const url = joinUrl(baseUrl, `/courses/${encodeURIComponent(courseId)}/documents`);
      const xhr = createXhr();
      xhr.open('POST', url);
      const token = authToken();
      if (token !== null) xhr.setRequestHeader('Authorization', `Bearer ${token}`);

      const cleanup = (): void => {
        uploadOptions.signal?.removeEventListener('abort', onAbort);
      };
      const onAbort = (): void => {
        xhr.abort();
        cleanup();
        reject(new DOMException('Aborted', 'AbortError'));
      };

      if (uploadOptions.signal !== undefined) {
        if (uploadOptions.signal.aborted) {
          onAbort();
          return;
        }
        uploadOptions.signal.addEventListener('abort', onAbort);
      }

      if (xhr.upload !== null && xhr.upload !== undefined) {
        xhr.upload.onprogress = (event: ProgressEvent) => {
          if (event.lengthComputable && event.total > 0) {
            uploadOptions.onProgress?.(event.loaded / event.total);
          }
        };
      }
      xhr.onload = () => {
        cleanup();
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            resolve(JSON.parse(xhr.responseText) as UploadDocumentResponse);
          } catch (error) {
            reject(new ApiError(`上传响应解析失败：${url}`, { status: xhr.status, url, cause: error }));
          }
          return;
        }
        const apiError = buildApiError(xhr.status, url, xhr.responseText, onError);
        reject(apiError);
      };
      xhr.onerror = () => {
        cleanup();
        const apiError = new ApiError(`请求失败：${url}`, { status: 0, url });
        onError?.(apiError);
        reject(apiError);
      };
      xhr.onabort = () => {
        cleanup();
        reject(new DOMException('Aborted', 'AbortError'));
      };

      const form = new FormData();
      form.append('kind', kind);
      form.append('file', file, file.name);
      xhr.send(form);
    });

  const subscribeJobEvents = (
    jobId: string,
    sseOptions: SseSubscribeOptions,
  ): SseSubscription => {
    const url = joinUrl(baseUrl, `/jobs/${encodeURIComponent(jobId)}/events`);
    return subscribeSse(url, {
      ...sseOptions,
      fetchImpl,
      headers: authHeaders(sseOptions.headers),
    });
  };

  return {
    baseUrl,
    get: request,
    post,
    health,
    listCourses,
    createCourse,
    ingestCourse,
    uploadDocument,
    getGraph,
    getQuiz,
    grade,
    getState,
    saveState,
    createPlan,
    dryRunPlan,
    subscribeJobEvents,
  };
}

let activeClient: ApiClient | null = null;

export function setApiClient(client: ApiClient): void {
  activeClient = client;
}

export function getApiClient(): ApiClient {
  if (activeClient === null) {
    throw new Error('API 客户端尚未初始化：请在 main.ts 调用 setApiClient');
  }
  return activeClient;
}
