import { describe, expect, it, vi } from 'vitest';

import { createApiClient, type PlanDryRunRequest, type PlanRequest } from './client.js';
import { ApiError } from './errors.js';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('API 客户端统一错误处理', () => {
  it('非 2xx 收敛为 ApiError 并触发 onError', async () => {
    const onError = vi.fn();
    const client = createApiClient({
      fetchImpl: async () => new Response('boom', { status: 500 }),
      onError,
    });

    await expect(client.get('/courses')).rejects.toBeInstanceOf(ApiError);
    expect(onError).toHaveBeenCalledTimes(1);
    const error = onError.mock.calls[0]?.[0] as ApiError;
    expect(error.status).toBe(500);
    expect(error.body).toBe('boom');
    expect(error.message).toContain('请求失败（500）');
  });

  it('网络异常收敛为 status 0 的 ApiError', async () => {
    const onError = vi.fn();
    const client = createApiClient({
      fetchImpl: async () => {
        throw new TypeError('network down');
      },
      onError,
    });

    await expect(client.get('/graph')).rejects.toBeInstanceOf(ApiError);
    expect(onError).toHaveBeenCalledTimes(1);
    expect((onError.mock.calls[0]?.[0] as ApiError).status).toBe(0);
  });

  it('成功响应解析为 JSON', async () => {
    const client = createApiClient({ fetchImpl: async () => jsonResponse({ ok: true }) });
    await expect(client.get<{ ok: boolean }>('/health')).resolves.toEqual({ ok: true });
  });

  it('主动取消不触发统一 toast', async () => {
    const onError = vi.fn();
    const controller = new AbortController();
    const client = createApiClient({
      fetchImpl: (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        }),
      onError,
    });

    const request = client.get('/courses', { signal: controller.signal });
    controller.abort();
    await expect(request).rejects.toThrow(/Aborted/u);
    expect(onError).not.toHaveBeenCalled();
  });

  it('health 走根 /health 而不是 /api/v1/health', async () => {
    const urls: string[] = [];
    const client = createApiClient({
      fetchImpl: async (input) => {
        urls.push(String(input));
        return jsonResponse({ status: 'ok', version: '0.1.0' });
      },
    });

    await expect(client.health()).resolves.toEqual({ status: 'ok', version: '0.1.0' });
    expect(urls).toEqual(['/health']);
  });

  it('订阅 job 事件拼出 /jobs/:jobId/events', async () => {
    const urls: string[] = [];
    const client = createApiClient({
      fetchImpl: async (input) => {
        urls.push(String(input));
        return new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(new TextEncoder().encode('id: 1\ndata: {}\n\n'));
            },
          }),
          { status: 200, headers: { 'content-type': 'text/event-stream' } },
        );
      },
    });

    const subscription = client.subscribeJobEvents('job 1', { onEvent: () => undefined });
    await vi.waitFor(() => expect(urls).toHaveLength(1));
    expect(urls[0]).toBe('/api/v1/jobs/job%201/events');
    subscription.close();
  });
});

describe('WEB-02/WEB-04 API 客户端契约', () => {
  it('业务请求自动携带 Bearer subject，/health 不携带', async () => {
    const seen: { url: string; headers: Record<string, string> }[] = [];
    const client = createApiClient({
      getAuthToken: () => 'qa_user_a',
      fetchImpl: async (input, init) => {
        seen.push({
          url: String(input),
          headers: (init?.headers ?? {}) as Record<string, string>,
        });
        return jsonResponse({ status: 'ok', version: '0.1.0' });
      },
    });

    await client.health();
    await client.get('/courses');
    expect(seen[0]?.url).toBe('/health');
    expect(seen[0]?.headers['Authorization']).toBeUndefined();
    expect(seen[1]?.url).toBe('/api/v1/courses');
    expect(seen[1]?.headers['Authorization']).toBe('Bearer qa_user_a');
  });

  it('listCourses / createCourse / ingestCourse 走对应路径与载荷', async () => {
    const requests: { url: string; method: string; body: unknown; auth?: string }[] = [];
    const client = createApiClient({
      getAuthToken: () => 'qa_user_a',
      fetchImpl: async (input, init) => {
        const headers = (init?.headers ?? {}) as Record<string, string>;
        const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
        requests.push({
          url: String(input),
          method: init?.method ?? 'GET',
          body,
          ...(headers['Authorization'] === undefined ? {} : { auth: headers['Authorization'] }),
        });
        if (String(input).endsWith('/courses') && init?.method === 'POST') {
          return jsonResponse({ courseId: 'c_1' }, 201);
        }
        if (String(input).endsWith('/ingest')) return jsonResponse({ jobId: 'j_1' }, 202);
        return jsonResponse({ courses: [{ id: 'c_1', name: '课', status: 'parsing', createdAt: 't' }] });
      },
    });

    await expect(client.listCourses()).resolves.toMatchObject({
      courses: [{ id: 'c_1', name: '课', status: 'parsing' }],
    });
    await expect(client.createCourse({ name: '计算机网络', licenseAck: true })).resolves.toEqual({
      courseId: 'c_1',
    });
    await expect(
      client.ingestCourse('c_1', { examsText: '真题', scopeText: '范围', homeworkText: '作业' }),
    ).resolves.toEqual({ jobId: 'j_1' });

    expect(requests).toEqual([
      { url: '/api/v1/courses', method: 'GET', auth: 'Bearer qa_user_a' },
      {
        url: '/api/v1/courses',
        method: 'POST',
        body: { name: '计算机网络', licenseAck: true },
        auth: 'Bearer qa_user_a',
      },
      {
        url: '/api/v1/courses/c_1/ingest',
        method: 'POST',
        body: { examsText: '真题', scopeText: '范围', homeworkText: '作业' },
        auth: 'Bearer qa_user_a',
      },
    ]);
  });

  it('getState / saveState 走 API-01 state 路径并返回完整状态', async () => {
    const requests: { url: string; method: string; body: unknown }[] = [];
    const state = {
      schemaVersion: 2,
      courseId: 'c_1',
      target: 90,
      dailyBudget: [{ date: '2026-12-20', minutes: 60 }],
      examDate: '2026-12-21',
      scopeText: '重点',
      nodeStates: {},
      done: [],
      edits: { edges: {}, addedEdges: [], nodes: {}, forcedInclude: [], diagramOverride: {} },
      params: {},
      progress: {},
    };
    const client = createApiClient({
      getAuthToken: () => 'qa_user_a',
      fetchImpl: async (input, init) => {
        requests.push({
          url: String(input),
          method: init?.method ?? 'GET',
          body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
        });
        return jsonResponse(state);
      },
    });

    await expect(client.getState('c_1')).resolves.toEqual(state);
    await expect(
      client.saveState('c_1', {
        target: 90,
        dailyBudget: [{ date: '2026-12-20', minutes: 60 }],
        examDate: '2026-12-21',
        scopeText: '重点',
      }),
    ).resolves.toEqual(state);
    expect(requests).toEqual([
      { url: '/api/v1/courses/c_1/state', method: 'GET', body: undefined },
      {
        url: '/api/v1/courses/c_1/state',
        method: 'POST',
        body: {
          target: 90,
          dailyBudget: [{ date: '2026-12-20', minutes: 60 }],
          examDate: '2026-12-21',
          scopeText: '重点',
        },
      },
    ]);
  });

  it('非 2xx 统一错误体提取服务端 message 与 code', async () => {
    const onError = vi.fn();
    const client = createApiClient({
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            error: { code: 'UNSUPPORTED_FORMAT', message: '请另存为 .pptx', retryable: false },
          }),
          { status: 415, headers: { 'content-type': 'application/json' } },
        ),
      onError,
    });

    await expect(client.post('/courses/c_1/documents', {})).rejects.toMatchObject({
      status: 415,
      code: 'UNSUPPORTED_FORMAT',
    });
    const error = onError.mock.calls[0]?.[0] as ApiError;
    expect(error.message).toContain('请另存为 .pptx');
    expect(error.message).toContain('415');
  });

  it('uploadDocument 使用 XHR 上报进度、携带 Bearer 与 multipart kind/file', async () => {
    interface FakeXhr {
      method: string;
      url: string;
      headers: Record<string, string>;
      body: unknown;
      upload: { onprogress: ((event: ProgressEvent) => void) | null };
      onload: (() => void) | null;
      onerror: (() => void) | null;
      onabort: (() => void) | null;
      status: number;
      responseText: string;
      open: (method: string, url: string) => void;
      setRequestHeader: (key: string, value: string) => void;
      send: (body: unknown) => void;
      abort: () => void;
    }
    const created: FakeXhr[] = [];
    const client = createApiClient({
      getAuthToken: () => 'qa_user_a',
      createXhr: () => {
        const xhr: FakeXhr = {
          method: '',
          url: '',
          headers: {},
          body: undefined,
          upload: { onprogress: null },
          onload: null,
          onerror: null,
          onabort: null,
          status: 0,
          responseText: '',
          open(method, url) {
            this.method = method;
            this.url = url;
          },
          setRequestHeader(key, value) {
            this.headers[key] = value;
          },
          send(body) {
            this.body = body;
            this.upload.onprogress?.({
              lengthComputable: true,
              loaded: 50,
              total: 100,
            } as ProgressEvent);
            queueMicrotask(() => {
              this.status = 202;
              this.responseText = JSON.stringify({ docId: 'd_1' });
              this.onload?.();
            });
          },
          abort() {
            this.onabort?.();
          },
        };
        created.push(xhr);
        return xhr as unknown as XMLHttpRequest;
      },
    });

    const progress: number[] = [];
    await expect(
      client.uploadDocument('c_1', new File(['hello'], 'a.pptx'), 'pptx', {
        onProgress: (ratio) => progress.push(ratio),
      }),
    ).resolves.toEqual({ docId: 'd_1' });

    expect(progress).toEqual([0.5]);
    const xhr = created[0];
    expect(xhr?.method).toBe('POST');
    expect(xhr?.url).toBe('/api/v1/courses/c_1/documents');
    expect(xhr?.headers['Authorization']).toBe('Bearer qa_user_a');
    expect(xhr?.body).toBeInstanceOf(FormData);
    const body = xhr?.body as FormData;
    expect(body.get('kind')).toBe('pptx');
    expect((body.get('file') as File).name).toBe('a.pptx');
  });

  it('uploadDocument 非 2xx 触发 onError 并携带服务端错误信息', async () => {
    const onError = vi.fn();
    const client = createApiClient({
      onError,
      createXhr: () => {
        const xhr = {
          method: '',
          url: '',
          headers: {} as Record<string, string>,
          body: undefined as unknown,
          upload: { onprogress: null as ((event: ProgressEvent) => void) | null },
          onload: null as (() => void) | null,
          onerror: null as (() => void) | null,
          onabort: null as (() => void) | null,
          status: 0,
          responseText: '',
          open(method: string, url: string) {
            this.method = method;
            this.url = url;
          },
          setRequestHeader(key: string, value: string) {
            this.headers[key] = value;
          },
          send() {
            queueMicrotask(() => {
              this.status = 413;
              this.responseText = JSON.stringify({
                error: { code: 'PAYLOAD_TOO_LARGE', message: '单文件超过 200 MB 上限' },
              });
              this.onload?.();
            });
          },
          abort() {},
        };
        return xhr as unknown as XMLHttpRequest;
      },
    });

    await expect(
      client.uploadDocument('c_1', new File(['x'], 'big.pdf'), 'pdf'),
    ).rejects.toMatchObject({ status: 413, code: 'PAYLOAD_TOO_LARGE' });
    const error = onError.mock.calls[0]?.[0] as ApiError;
    expect(error.message).toContain('单文件超过 200 MB 上限');
  });
});

describe('WEB-03/WEB-05 API 客户端契约', () => {
  it('getGraph 读取 /courses/:id/graph 完整图谱', async () => {
    const urls: string[] = [];
    const graph = { schemaVersion: 2, courseId: 'c_1', chapters: [], nodes: [], edges: [] };
    const client = createApiClient({
      getAuthToken: () => 'qa_user_a',
      fetchImpl: async (input) => {
        urls.push(String(input));
        return jsonResponse(graph);
      },
    });
    await expect(client.getGraph('c_1')).resolves.toEqual(graph);
    expect(urls).toEqual(['/api/v1/courses/c_1/graph']);
  });

  it('getQuiz 仅带 usage 参数取答前投影数组', async () => {
    const urls: string[] = [];
    const items = [
      {
        id: 'q_1',
        courseId: 'c_1',
        chapterId: 'ch_1',
        nodeId: 'n_1',
        qtype: 'single_choice',
        stem: '题目',
        options: [
          { key: 'A', text: '甲' },
          { key: 'B', text: '乙' },
        ],
        evidence: [{ docId: 'd_1', page: 1, blocks: ['b1'] }],
        trustTier: 'human_verified',
        usage: 'diagnostic',
      },
    ];
    const client = createApiClient({
      fetchImpl: async (input) => {
        urls.push(String(input));
        return jsonResponse(items);
      },
    });
    await expect(client.getQuiz('c_1', { usage: 'diagnostic' })).resolves.toEqual(items);
    expect(urls).toEqual(['/api/v1/courses/c_1/quiz?usage=diagnostic']);
  });

  it('grade 提交 { itemId, answer } 并返回判分与解析', async () => {
    const requests: { url: string; method: string; body: unknown }[] = [];
    const client = createApiClient({
      fetchImpl: async (input, init) => {
        requests.push({
          url: String(input),
          method: init?.method ?? 'GET',
          body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
        });
        return jsonResponse({ correct: true, explanation: '因为 1+1=2' });
      },
    });
    await expect(client.grade('q_1', 'A')).resolves.toEqual({
      correct: true,
      explanation: '因为 1+1=2',
    });
    expect(requests).toEqual([
      { url: '/api/v1/grade', method: 'POST', body: { itemId: 'q_1', answer: 'A' } },
    ]);
  });

  it('WEB-06 createPlan 以 POST /courses/:id/plan 提交 { state, params } 并返回 Plan', async () => {
    const requests: { url: string; method: string; body: unknown }[] = [];
    const plan = { tasks: [], sprint: [], defer: [], expected: { before: 40, after: 40, target: 80, threshold: 80, feasible: false }, warnings: [], design: { judgments: [], diagramQueue: [], audioQueue: [], summary: { totalNodes: 0, diagramRequired: 0, listenFirst: 0 } } };
    const client = createApiClient({
      getAuthToken: () => 'qa_user_a',
      fetchImpl: async (input, init) => {
        requests.push({
          url: String(input),
          method: init?.method ?? 'GET',
          body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
        });
        return jsonResponse(plan);
      },
    });
    const request: PlanRequest = {
      state: {
        schemaVersion: 2,
        courseId: 'c_1',
        target: 80,
        dailyBudget: [],
        nodeStates: {},
        done: [],
        edits: { edges: {}, addedEdges: [], nodes: {}, forcedInclude: [], diagramOverride: {} },
        params: {},
        progress: {},
      },
      params: {
        target: 80,
        pPost: 0.85,
        pFloor: 0.15,
        margin: 0,
        softMode: 'discount',
        softDiscount: 0.15,
        bufferRatio: 0.1,
        minChunk: 15,
        splitThreshold: 60,
        stabilityBoost: 1.15,
        swapRounds: 50,
        confusionThreshold: 0.62,
        diagramBudget: 24,
      },
    };
    await expect(client.createPlan('c_1', request)).resolves.toEqual(plan);
    expect(requests).toEqual([
      { url: '/api/v1/courses/c_1/plan', method: 'POST', body: request },
    ]);
  });

  it('WEB-14 dryRunPlan 以 POST /courses/:id/plan/dry-run 提交 edit 并返回 dryRun 标记', async () => {
    const requests: { url: string; method: string; body: unknown }[] = [];
    const plan = {
      tasks: [],
      sprint: [],
      defer: [],
      expected: { before: 40, after: 40, target: 80, threshold: 80, feasible: false },
      warnings: [],
      design: {
        judgments: [],
        diagramQueue: [],
        audioQueue: [],
        summary: { totalNodes: 0, diagramRequired: 0, listenFirst: 0 },
      },
      dryRun: true,
    };
    const client = createApiClient({
      getAuthToken: () => 'qa_user_a',
      fetchImpl: async (input, init) => {
        requests.push({
          url: String(input),
          method: init?.method ?? 'GET',
          body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
        });
        return jsonResponse(plan);
      },
    });
    const request: PlanDryRunRequest = { edit: { forcedInclude: ['n3'] } };
    await expect(client.dryRunPlan('c_1', request)).resolves.toEqual(plan);
    expect(requests).toEqual([
      { url: '/api/v1/courses/c_1/plan/dry-run', method: 'POST', body: request },
    ]);
  });
});

describe('WEB-12 音频 API 客户端契约', () => {
  it('getAudio 保留 202 pending/none/failed 元数据且区分 404 missing', async () => {
    const client = createApiClient({
      getAuthToken: () => 'qa_user_a',
      fetchImpl: async (input) => {
        const url = String(input);
        if (url.endsWith('/n_pending')) {
          return jsonResponse(
            {
              status: 'running',
              jobId: 'j_a1',
              readyChunks: 1,
              firstChunkUrl: '/api/v1/courses/c_1/audio/n_pending/chunks/0',
            },
            202,
          );
        }
        if (url.endsWith('/n_none')) {
          return jsonResponse(
            {
              status: 'none',
              reason: 'TTS_BUDGET_EXCEEDED',
              scriptText: '测试口播',
            },
            202,
          );
        }
        if (url.endsWith('/n_failed')) {
          return jsonResponse({ status: 'failed', reason: 'TTS_TIMEOUT', scriptText: '保留稿件' }, 202);
        }
        return new Response(null, { status: 404 });
      },
    });

    await expect(client.getAudio('c_1', 'n_pending')).resolves.toEqual({
      status: 'pending',
      meta: {
        status: 'running',
        jobId: 'j_a1',
        readyChunks: 1,
        firstChunkUrl: '/api/v1/courses/c_1/audio/n_pending/chunks/0',
      },
    });
    await expect(client.getAudio('c_1', 'n_none')).resolves.toEqual({
      status: 'none',
      meta: { status: 'none', reason: 'TTS_BUDGET_EXCEEDED', scriptText: '测试口播' },
    });
    await expect(client.getAudio('c_1', 'n_failed')).resolves.toEqual({
      status: 'failed',
      meta: { status: 'failed', reason: 'TTS_TIMEOUT', scriptText: '保留稿件' },
    });
    await expect(client.getAudio('c_1', 'n_missing')).resolves.toEqual({ status: 'missing' });
  });

  it('generateAudio 与 fetchAuthenticatedBlob 携带 Bearer 且不重复拼 /api/v1', async () => {
    const seen: { url: string; method: string; auth?: string; body?: unknown }[] = [];
    const client = createApiClient({
      getAuthToken: () => 'qa_user_a',
      fetchImpl: async (input, init) => {
        const headers = (init?.headers ?? {}) as Record<string, string>;
        seen.push({
          url: String(input),
          method: init?.method ?? 'GET',
          ...(headers['Authorization'] === undefined ? {} : { auth: headers['Authorization'] }),
          ...(typeof init?.body === 'string' ? { body: JSON.parse(init.body) } : {}),
        });
        if (init?.method === 'POST') return jsonResponse({ jobId: 'j_gen_1', cached: true }, 202);
        return new Response(new Uint8Array([1, 2, 3]), {
          status: 200,
          headers: { 'content-type': 'audio/mpeg' },
        });
      },
    });

    await expect(
      client.generateAudio('c_1', 'n_1', { voiceProfileId: 'zh-female-warm' }),
    ).resolves.toEqual({ jobId: 'j_gen_1', cached: true });

    const fetched = await client.fetchAuthenticatedBlob('/api/v1/courses/c_1/audio/n_1/stream');
    expect(fetched.contentType).toBe('audio/mpeg');
    expect(fetched.blob.size).toBe(3);

    expect(seen).toEqual([
      {
        url: '/api/v1/courses/c_1/audio/n_1',
        method: 'POST',
        auth: 'Bearer qa_user_a',
        body: { voiceProfileId: 'zh-female-warm' },
      },
      {
        url: '/api/v1/courses/c_1/audio/n_1/stream',
        method: 'GET',
        auth: 'Bearer qa_user_a',
      },
    ]);
  });
});

describe('WEB-16 导出与删除 API 客户端契约', () => {
  it('exportAll / deleteCourse / verifyCourseDeletion 走对应方法路径与 Bearer', async () => {
    const seen: { url: string; method: string; auth?: string }[] = [];
    const client = createApiClient({
      getAuthToken: () => 'qa_user_a',
      fetchImpl: async (input, init) => {
        const headers = (init?.headers ?? {}) as Record<string, string>;
        seen.push({
          url: String(input),
          method: init?.method ?? 'GET',
          ...(headers['Authorization'] === undefined ? {} : { auth: headers['Authorization'] }),
        });
        const url = String(input);
        if (url.endsWith('/export')) {
          return new Response(new Uint8Array([80, 75]), {
            status: 200,
            headers: {
              'content-type': 'application/zip',
              'content-disposition': 'attachment; filename="examgraph-export-2026-12-25.zip"',
            },
          });
        }
        if (init?.method === 'DELETE') return new Response(null, { status: 204 });
        return jsonResponse({
          courseId: 'c_1',
          status: 'purged',
          allClear: true,
          residuals: { courses: 0, objects: 0 },
          sharedAudioPreserved: 0,
        });
      },
    });

    const exported = await client.exportAll();
    expect(exported.filename).toBe('examgraph-export-2026-12-25.zip');
    expect(exported.contentType).toBe('application/zip');

    await client.deleteCourse('c_1');
    const verified = await client.verifyCourseDeletion('c_1');
    expect(verified.allClear).toBe(true);

    expect(seen).toEqual([
      { url: '/api/v1/export', method: 'GET', auth: 'Bearer qa_user_a' },
      { url: '/api/v1/courses/c_1', method: 'DELETE', auth: 'Bearer qa_user_a' },
      { url: '/api/v1/courses/c_1/deletion-verify', method: 'GET', auth: 'Bearer qa_user_a' },
    ]);
  });
});
