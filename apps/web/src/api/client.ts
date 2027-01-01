import type {
  AudioAsset,
  CourseGraph,
  DiagramSpec,
  DocDiagnostic,
  DocKind,
  DocPage,
  Evidence,
  LearningEvent,
  Lecture,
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

/** WEB-06/WEB-07：`POST /courses/:id/plan` 请求体（§7.1 / API-03）。 */
export interface PlanRequest {
  state: UserStudyState;
  params: PlanParams;
  selfcheckFailed?: string[];
  addSelfcheckFailed?: string[];
  misunderstood?: string[];
  addMisunderstood?: string[];
}

export interface LecturesBatchResponse {
  lectures: Lecture[];
  generatedAtByNode: Record<string, string>;
}

export type LectureFetchResult =
  | { status: 'ready'; lecture: Lecture; generatedAt?: string }
  | { status: 'pending' | 'queued' | 'running'; jobId?: string };

export interface AudioPendingMeta {
  status: 'pending' | 'queued' | 'running' | 'failed' | 'none';
  jobId?: string;
  readyChunks?: number;
  readyChunkUrls?: string[];
  firstChunkUrl?: string;
  scriptText?: string;
  reason?: string;
}

export type AudioFetchResult =
  | { status: 'ready'; asset: AudioAsset }
  | { status: 'pending'; meta?: AudioPendingMeta }
  | { status: 'none'; meta?: AudioPendingMeta }
  | { status: 'failed'; meta?: AudioPendingMeta }
  | { status: 'missing' | 'error' };

export interface AudioPlayUrlResponse {
  url: string;
  expiresAt: string;
}

export interface GenerateAudioResponse {
  jobId: string;
  cached?: boolean;
}

export interface AuthenticatedBlobResponse {
  blob: Blob;
  contentType: string;
  filename?: string;
}

/** API-04 / WEB-16：`GET /courses/:id/deletion-verify` 响应 */
export interface CourseDeletionVerifyResponse {
  courseId: string;
  status: 'active' | 'pending' | 'purged' | 'failed';
  requestedAt?: string;
  purgeAfter?: string;
  purgedAt?: string;
  allClear: boolean;
  residuals: Record<string, number>;
  sharedAudioPreserved: number;
}

export type DiagramFetchResult =
  | {
      status: 'ready';
      spec: DiagramSpec;
      seq: number;
      svgUrl: string | null;
      anchorHits: number | null;
      anchorTotal: number | null;
    }
  | { status: 'pending'; jobId?: string }
  | { status: 'missing' | 'error' };

export interface DiagramGenerateResponse {
  jobId: string;
  seq: number;
  reused: boolean;
}

/** D2-6：可见页 → 渲染 PDF 页号映射 */
export type RenderPageMapDto =
  | { kind: 'identity'; visiblePages: number; pdfPages: number }
  | { kind: 'unknown'; visiblePages: number; pdfPages: number; reason: string };

/** WEB-15：`GET /courses/:id/documents/:docId/pdf-info` 只读响应 */
export interface DocumentPdfInfo {
  docId: string;
  kind: DocKind;
  pages: number;
  pdfUrl: string | null;
  hasBitmaps: boolean;
  layoutMismatch: boolean;
  scanned: boolean;
  diagnostics: DocDiagnostic[];
  pageMap: RenderPageMapDto;
}

/** WEB-14：`POST /courses/:id/plan/dry-run` 请求体（API-03 公开契约）。 */
export interface PlanDryRunRequest {
  edit: Partial<UserStudyState['edits']>;
  state?: UserStudyState;
  params?: PlanParams;
  addMisunderstood?: string[];
  addSelfcheckFailed?: string[];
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
  getLectures: (courseId: string) => Promise<LecturesBatchResponse>;
  getLecture: (courseId: string, nodeId: string) => Promise<LectureFetchResult>;
  getDocPage: (courseId: string, docId: string, page: number) => Promise<DocPage>;
  getDocPages: (courseId: string, docId: string, pages: readonly number[]) => Promise<DocPage[]>;
  getDocumentPdfInfo: (courseId: string, docId: string) => Promise<DocumentPdfInfo>;
  getAudio: (courseId: string, nodeId: string) => Promise<AudioFetchResult>;
  getAudioPlayUrl?: (
    courseId: string,
    nodeId: string,
    options?: { kind?: 'stream' | 'chunk'; chunkIndex?: number },
  ) => Promise<AudioPlayUrlResponse>;
  generateAudio: (
    courseId: string,
    nodeId: string,
    body?: { voiceProfileId?: string },
    options?: ApiRequestOptions,
  ) => Promise<GenerateAudioResponse>;
  fetchAuthenticatedBlob: (
    url: string,
    options?: { signal?: AbortSignal; silentError?: boolean },
  ) => Promise<AuthenticatedBlobResponse>;
  getDiagram: (courseId: string, nodeId: string, seq?: number) => Promise<DiagramFetchResult>;
  requestDiagram: (
    courseId: string,
    nodeId: string,
    options?: { variant?: boolean },
  ) => Promise<DiagramGenerateResponse>;
  getDiagramSvg: (courseId: string, nodeId: string, seq?: number) => Promise<string>;
  postEvents: (courseId: string, events: LearningEvent[]) => Promise<void>;
  getQuiz: (courseId: string, query?: QuizQuery) => Promise<QuizQuestionProjection[]>;
  grade: (itemId: string, answer: string) => Promise<GradeResponse>;
  getState: (courseId: string) => Promise<UserStudyState>;
  saveState: (
    courseId: string,
    patch: StatePatch,
    options?: { keepalive?: boolean },
  ) => Promise<UserStudyState>;
  createPlan: (courseId: string, request: PlanRequest) => Promise<Plan>;
  dryRunPlan: (
    courseId: string,
    request: PlanDryRunRequest,
    options?: ApiRequestOptions,
  ) => Promise<PlanDryRunResponse>;
  exportAll: () => Promise<AuthenticatedBlobResponse>;
  deleteCourse: (courseId: string) => Promise<void>;
  verifyCourseDeletion: (courseId: string) => Promise<CourseDeletionVerifyResponse>;
  subscribeJobEvents: (jobId: string, options: SseSubscribeOptions) => SseSubscription;
}

function joinUrl(baseUrl: string, path: string): string {
  if (/^https?:\/\//u.test(path)) return path;
  const base = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl;
  if (base !== '' && (path === base || path.startsWith(`${base}/`))) return path;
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

  const saveState = (
    courseId: string,
    patch: StatePatch,
    options?: { keepalive?: boolean },
  ): Promise<UserStudyState> =>
    post<UserStudyState>(
      `/courses/${encodeURIComponent(courseId)}/state`,
      patch,
      options?.keepalive === true ? { keepalive: true } : undefined,
    );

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

  const fetchWithStatus = async (
    path: string,
    silentError = true,
  ): Promise<{ status: number; body: unknown; headers: Headers }> => {
    const url = joinUrl(baseUrl, path);
    const headers = authHeaders();
    const response = await fetchImpl(url, { headers });
    if (response.status === 404) return { status: 404, body: null, headers: response.headers };
    if (!response.ok) {
      let text: string | null;
      try {
        text = await response.text();
      } catch {
        text = null;
      }
      throw buildApiError(response.status, url, text, silentError ? undefined : onError);
    }
    if (response.status === 204) return { status: 204, body: null, headers: response.headers };
    return {
      status: response.status,
      body: (await response.json()) as unknown,
      headers: response.headers,
    };
  };

  const getLectures = (courseId: string): Promise<LecturesBatchResponse> =>
    request<LecturesBatchResponse>(
      `/courses/${encodeURIComponent(courseId)}/lectures`,
      undefined,
      true,
    );

  const getLecture = async (courseId: string, nodeId: string): Promise<LectureFetchResult> => {
    const result = await fetchWithStatus(
      `/courses/${encodeURIComponent(courseId)}/lectures/${encodeURIComponent(nodeId)}`,
      true,
    );
    if (result.status === 202 || result.status === 404) {
      const record = (result.body ?? {}) as Record<string, unknown>;
      const rawStatus = record['status'];
      const status =
        rawStatus === 'running' || rawStatus === 'queued' ? rawStatus : 'pending';
      return {
        status,
        ...(typeof record['jobId'] === 'string' ? { jobId: record['jobId'] } : {}),
      };
    }
    const lastModified = result.headers.get('last-modified');
    return {
      status: 'ready',
      lecture: result.body as Lecture,
      ...(lastModified !== null && lastModified.trim() !== ''
        ? { generatedAt: lastModified.trim() }
        : {}),
    };
  };

  const getDocPage = (courseId: string, docId: string, page: number): Promise<DocPage> =>
    request<DocPage>(
      `/courses/${encodeURIComponent(courseId)}/doc-pages?docId=${encodeURIComponent(docId)}&page=${encodeURIComponent(String(page))}`,
      undefined,
      true,
    );

  const getDocPages = async (
    courseId: string,
    docId: string,
    pages: readonly number[],
  ): Promise<DocPage[]> => {
    const unique = [...new Set(pages.filter((p) => Number.isSafeInteger(p) && p >= 1))].sort(
      (a, b) => a - b,
    );
    if (unique.length === 0) return [];
    const res = await request<{ pages: DocPage[] }>(
      `/courses/${encodeURIComponent(courseId)}/doc-pages?docId=${encodeURIComponent(docId)}&pages=${unique.join(',')}`,
      undefined,
      true,
    );
    return res.pages;
  };

  const getDocumentPdfInfo = (courseId: string, docId: string): Promise<DocumentPdfInfo> =>
    request<DocumentPdfInfo>(
      `/courses/${encodeURIComponent(courseId)}/documents/${encodeURIComponent(docId)}/pdf-info`,
      undefined,
      true,
    );

  const parseAudioPendingMeta = (raw: unknown): AudioPendingMeta | undefined => {
    if (raw === null || typeof raw !== 'object') return undefined;
    const record = raw as Record<string, unknown>;
    const rawStatus = record['status'];
    const status: AudioPendingMeta['status'] =
      rawStatus === 'queued' ||
      rawStatus === 'running' ||
      rawStatus === 'failed' ||
      rawStatus === 'none'
        ? rawStatus
        : 'pending';
    const meta: AudioPendingMeta = { status };
    if (typeof record['jobId'] === 'string') meta.jobId = record['jobId'];
    if (typeof record['readyChunks'] === 'number') meta.readyChunks = record['readyChunks'];
    if (Array.isArray(record['readyChunkUrls'])) {
      meta.readyChunkUrls = record['readyChunkUrls'].filter(
        (item): item is string => typeof item === 'string',
      );
    }
    if (typeof record['firstChunkUrl'] === 'string') meta.firstChunkUrl = record['firstChunkUrl'];
    if (typeof record['scriptText'] === 'string') meta.scriptText = record['scriptText'];
    if (typeof record['reason'] === 'string') meta.reason = record['reason'];
    return meta;
  };

  const getAudio = async (courseId: string, nodeId: string): Promise<AudioFetchResult> => {
    try {
      const result = await fetchWithStatus(
        `/courses/${encodeURIComponent(courseId)}/audio/${encodeURIComponent(nodeId)}`,
        true,
      );
      if (result.status === 404) return { status: 'missing' };
      if (result.status === 202) {
        const meta = parseAudioPendingMeta(result.body);
        if (meta?.status === 'none') return { status: 'none', meta };
        if (meta?.status === 'failed') return { status: 'failed', meta };
        return meta === undefined ? { status: 'pending' } : { status: 'pending', meta };
      }
      return { status: 'ready', asset: result.body as AudioAsset };
    } catch {
      return { status: 'error' };
    }
  };

  const getAudioPlayUrl = (
    courseId: string,
    nodeId: string,
    playOptions: { kind?: 'stream' | 'chunk'; chunkIndex?: number } = {},
  ): Promise<AudioPlayUrlResponse> => {
    const query = new URLSearchParams();
    if (playOptions.kind === 'chunk') {
      query.set('kind', 'chunk');
      query.set('chunkIndex', String(playOptions.chunkIndex ?? 0));
    } else {
      query.set('kind', 'stream');
    }
    return request<AudioPlayUrlResponse>(
      `/courses/${encodeURIComponent(courseId)}/audio/${encodeURIComponent(nodeId)}/play-url?${query.toString()}`,
      undefined,
      true,
    );
  };

  const generateAudio = (
    courseId: string,
    nodeId: string,
    body: { voiceProfileId?: string } = {},
    requestOptions?: ApiRequestOptions,
  ): Promise<GenerateAudioResponse> =>
    post<GenerateAudioResponse>(
      `/courses/${encodeURIComponent(courseId)}/audio/${encodeURIComponent(nodeId)}`,
      body,
      undefined,
      requestOptions?.silentError === true,
    );

  const fetchAuthenticatedBlob = async (
    path: string,
    blobOptions: { signal?: AbortSignal; silentError?: boolean } = {},
  ): Promise<AuthenticatedBlobResponse> => {
    const url = joinUrl(baseUrl, path);
    let response: Response;
    try {
      response = await fetchImpl(url, {
        method: 'GET',
        headers: authHeaders(),
        ...(blobOptions.signal === undefined ? {} : { signal: blobOptions.signal }),
      });
    } catch (error) {
      if (isAbortError(error)) throw error;
      const apiError = new ApiError(`请求失败：${url}`, { status: 0, url, cause: error });
      if (blobOptions.silentError !== true) onError?.(apiError);
      throw apiError;
    }
    if (!response.ok) {
      let text: string | null;
      try {
        text = await response.text();
      } catch {
        text = null;
      }
      throw buildApiError(
        response.status,
        url,
        text,
        blobOptions.silentError === true ? undefined : onError,
      );
    }
    const disposition = response.headers.get('content-disposition') ?? '';
    const filenameMatch = /filename="([^"]+)"/i.exec(disposition);
    return {
      blob: await response.blob(),
      contentType: response.headers.get('content-type') ?? 'application/octet-stream',
      ...(filenameMatch?.[1] === undefined ? {} : { filename: filenameMatch[1] }),
    };
  };

  const getDiagram = async (
    courseId: string,
    nodeId: string,
    seq?: number,
  ): Promise<DiagramFetchResult> => {
    try {
      const qs = seq === undefined ? '' : `?seq=${encodeURIComponent(String(seq))}`;
      const url = joinUrl(
        baseUrl,
        `/courses/${encodeURIComponent(courseId)}/diagrams/${encodeURIComponent(nodeId)}${qs}`,
      );
      const response = await fetchImpl(url, {
        method: 'GET',
        headers: authHeaders(),
      });
      if (response.status === 404) return { status: 'missing' };
      const rawText = await response.text();
      if (!response.ok) return { status: 'error' };
      const parsed: unknown = rawText === '' ? {} : JSON.parse(rawText);
      if (response.status === 202) {
        const jobId =
          typeof parsed === 'object' &&
          parsed !== null &&
          typeof (parsed as Record<string, unknown>)['jobId'] === 'string'
            ? ((parsed as Record<string, unknown>)['jobId'] as string)
            : undefined;
        return jobId === undefined ? { status: 'pending' } : { status: 'pending', jobId };
      }
      const parseNum = (name: string): number | null => {
        const raw = response.headers.get(name);
        if (raw === null || raw.trim() === '') return null;
        const n = Number(raw);
        return Number.isFinite(n) && n >= 0 ? n : null;
      };
      return {
        status: 'ready',
        spec: parsed as DiagramSpec,
        seq: parseNum('x-diagram-seq') ?? 0,
        svgUrl: response.headers.get('x-diagram-svg-url'),
        anchorHits: parseNum('x-diagram-anchor-hits'),
        anchorTotal: parseNum('x-diagram-anchor-total'),
      };
    } catch {
      return { status: 'error' };
    }
  };

  const requestDiagram = (
    courseId: string,
    nodeId: string,
    options: { variant?: boolean } = {},
  ): Promise<DiagramGenerateResponse> =>
    post<DiagramGenerateResponse>(
      `/courses/${encodeURIComponent(courseId)}/diagrams/${encodeURIComponent(nodeId)}`,
      options.variant === true ? { variant: true } : {},
    );

  const getDiagramSvg = async (
    courseId: string,
    nodeId: string,
    seq?: number,
  ): Promise<string> => {
    const qs = seq === undefined ? '' : `?seq=${encodeURIComponent(String(seq))}`;
    const url = joinUrl(
      baseUrl,
      `/courses/${encodeURIComponent(courseId)}/diagrams/${encodeURIComponent(nodeId)}/svg${qs}`,
    );
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: authHeaders(),
    });
    const text = await response.text();
    if (!response.ok) throw buildApiError(response.status, url, text, onError);
    return text;
  };

  const postEvents = (courseId: string, events: LearningEvent[]): Promise<void> =>
    post<void>(`/courses/${encodeURIComponent(courseId)}/events`, events, undefined, true);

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

  const exportAll = (): Promise<AuthenticatedBlobResponse> =>
    fetchAuthenticatedBlob('/export');

  const deleteCourse = (courseId: string): Promise<void> =>
    request<void>(`/courses/${encodeURIComponent(courseId)}`, { method: 'DELETE' });

  const verifyCourseDeletion = (courseId: string): Promise<CourseDeletionVerifyResponse> =>
    request<CourseDeletionVerifyResponse>(
      `/courses/${encodeURIComponent(courseId)}/deletion-verify`,
      undefined,
      true,
    );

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
    getLectures,
    getLecture,
    getDocPage,
    getDocPages,
    getDocumentPdfInfo,
    getAudio,
    getAudioPlayUrl,
    generateAudio,
    fetchAuthenticatedBlob,
    getDiagram,
    requestDiagram,
    getDiagramSvg,
    postEvents,
    getQuiz,
    grade,
    getState,
    saveState,
    createPlan,
    dryRunPlan,
    exportAll,
    deleteCourse,
    verifyCourseDeletion,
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
