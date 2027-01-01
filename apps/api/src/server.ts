/**
 * @examgraph/api —— Fastify 服务入口。
 *
 * 路由与持久化实现由 API-* 交付；`GET /health` 保持公开（INFRA-01）。
 * `/api/v1` 下业务路由统一要求在 onRequest 阶段完成 Bearer 鉴权与按用户限流，
 * 并在 `withUserContext`（examgraph_app + app.user_id）下访问数据库以启用 RLS。
 *
 * 注意：`buildServer()` 必须是纯工厂——import 本模块不得监听端口，也不建立数据库连接。
 */
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';

import Fastify from 'fastify';
import type { FastifyServerOptions } from 'fastify';
import { Pool } from 'pg';

import {
  DEFAULT_STAGE_THINKING_POLICY,
  LLMClient,
  PreCallBudget,
  chatProvider,
  routesFromEnv,
} from '@examgraph/agent';
import type { StageClient, StageThinkingPolicy, ThinkingEffort } from '@examgraph/agent';
import {
  DEFAULT_VOLCENGINE_BASE_URL,
  DEFAULT_VOLCENGINE_MODEL,
  TTSClient,
  createVolcengineProvider,
} from '@examgraph/media';
import { SCHEMA_VERSION } from '@examgraph/schema';
import type { VoiceProfile } from '@examgraph/schema';

import { authenticateRequest, bindRequestUser } from './auth.js';
import {
  MAX_MULTIPART_BODY_BYTES,
  MAX_TEXT_BYTES,
  SSE_HEARTBEAT_MS,
  SSE_POLL_MS,
  maxTtsCharsPerCourseFromEnv,
  quotaFromEnv,
} from './config.js';
import type { QuotaConfig, RateLimitBucket, RateLimitRule } from './config.js';
import { installErrorHandlers } from './errors.js';
import { UserRateLimiter } from './rate-limit.js';
import { registerCourseRoutes } from './routes/courses.js';
import {
  DEFAULT_DELETION_SWEEP_INTERVAL_MS,
  registerDeleteRoutes,
  startDeletionSweepScheduler,
} from './routes/delete.js';
import {
  DEFAULT_INITIAL_DIAGRAM_COUNT,
  enqueueDiagramBatch,
  registerDiagramRoutes,
} from './routes/diagrams.js';
import type { DiagramGenerator } from './routes/diagrams.js';
import { registerExportRoutes } from './routes/export.js';
import { registerJobRoutes } from './routes/jobs.js';
import type { IngestJob } from './routes/jobs.js';
import { registerLectureRoutes } from './routes/lectures.js';
import type { LectureGenerator } from './routes/lectures.js';
import { registerPlanRoutes } from './routes/plans.js';
import { enqueueAudioBatch, registerAudioRoutes } from './workers/tts.js';
import { runCourseIngestJob } from './workers/ingest.js';
import { PgLedger, appendEvent } from './workers/ledger.js';
import { withUserContext } from './db.js';
import { createObjectStoreFromEnv } from './storage.js';
import type { ObjectStore } from './storage.js';

export const API_VERSION = '0.1.0';

const DEFAULT_LOCAL_DATABASE_URL =
  'postgresql://examgraph:examgraph_dev@localhost:5432/examgraph';

export interface ServerOptions {
  logger?: FastifyServerOptions['logger'];
  /** 仅用于测试/观测：默认 logger 的输出目的地，可捕获脱敏后的日志 */
  logStream?: { write(msg: string): void };
  pool?: Pool;
  objectStore?: ObjectStore;
  quota?: Partial<QuotaConfig>;
  now?: () => Date;
  rateLimits?: Partial<Record<RateLimitBucket, RateLimitRule>>;
  sseHeartbeatMs?: number;
  ssePollMs?: number;
  signedUrlSecret?: string;
  jobRunner?: (job: IngestJob) => void | Promise<void>;
  lectureClient?: StageClient;
  lectureGenerator?: LectureGenerator;
  diagramClient?: StageClient;
  diagramGenerator?: DiagramGenerator;
  diagramVariantsEnabled?: boolean;
  ttsClient?: TTSClient;
  voiceProfiles?: Readonly<Record<string, VoiceProfile>>;
  autoPurgeOnDelete?: boolean;
  /** 到期软删（24h）及失败重试周期扫描间隔（毫秒）；传 0 禁用定时器，默认 15 分钟 */
  deletionSweepIntervalMs?: number;
}

const DEFAULT_LOG_REDACT = {
  paths: [
    'req.headers.authorization',
    'req.headers.cookie',
    'examsText',
    'scopeText',
    'homeworkText',
    'stem',
    'answer',
    'explanation',
    'rawText',
    'reason',
    '*.examsText',
    '*.scopeText',
    '*.homeworkText',
    '*.stem',
    '*.answer',
    '*.explanation',
    '*.rawText',
    '*.reason',
    'body.examsText',
    'body.scopeText',
    'body.homeworkText',
    'body.stem',
    'body.answer',
    'body.explanation',
    'body.rawText',
    'body.reason',
  ],
  censor: '[REDACTED]',
};

export function buildServer(options: ServerOptions = {}) {
  const loggerOption =
    options.logger === undefined
      ? {
          level: process.env['LOG_LEVEL'] ?? 'info',
          redact: DEFAULT_LOG_REDACT,
          ...(options.logStream === undefined ? {} : { stream: options.logStream }),
        }
      : options.logger;
  const app = Fastify({
    logger: loggerOption,
    bodyLimit: MAX_TEXT_BYTES,
    routerOptions: { maxParamLength: 512 },
  });

  let pool = options.pool;
  let ownsPool = false;
  if (pool === undefined) {
    pool = new Pool({
      connectionString: process.env['DATABASE_URL'] ?? DEFAULT_LOCAL_DATABASE_URL,
    });
    ownsPool = true;
  }
  const activePool = pool;

  const objectStore = options.objectStore ?? createObjectStoreFromEnv();
  const now = options.now ?? (() => new Date());
  const quota: QuotaConfig = { ...quotaFromEnv(), ...(options.quota ?? {}) };
  const limiter = new UserRateLimiter({
    now: () => now().getTime(),
    ...(options.rateLimits === undefined ? {} : { rules: options.rateLimits }),
  });
  const envFileSecret = process.env['FILE_URL_SECRET'];
  const signedUrlSecret =
    options.signedUrlSecret ??
    (envFileSecret !== undefined && envFileSecret !== ''
      ? envFileSecret
      : randomBytes(32).toString('hex'));
  const sseHeartbeatMs = options.sseHeartbeatMs ?? SSE_HEARTBEAT_MS;
  const ssePollMs = options.ssePollMs ?? SSE_POLL_MS;
  const streamCleanups = new Set<() => void>();
  const backgroundTasks = new Set<Promise<void>>();
  const stopDeletionSweep = startDeletionSweepScheduler(
    activePool,
    objectStore,
    now,
    options.deletionSweepIntervalMs ?? DEFAULT_DELETION_SWEEP_INTERVAL_MS,
    (error) => {
      app.log.warn(
        { code: 'DELETION_SWEEP_ERROR', errorName: error instanceof Error ? error.name : 'unknown' },
        'deletion_sweep_failed',
      );
    },
  );

  app.addHook('onClose', async () => {
    await stopDeletionSweep();
    for (const cleanup of [...streamCleanups]) {
      try {
        cleanup();
      } catch {
        // 已关闭的连接
      }
    }
    streamCleanups.clear();
    if (backgroundTasks.size > 0) {
      await Promise.allSettled([...backgroundTasks]);
    }
    if (ownsPool) await activePool.end();
  });

  app.get('/health', async () => ({ status: 'ok' as const, version: API_VERSION }));

  app.addContentTypeParser(
    'multipart/form-data',
    { parseAs: 'buffer', bodyLimit: MAX_MULTIPART_BODY_BYTES },
    (_request, body, done) => {
      done(null, body);
    },
  );

  installErrorHandlers(app);

  app.register(async (api) => {
    api.addHook('onRequest', async (request) => {
      const config = request.routeOptions.config;
      if (config.public === true) return;
      const authorization = request.headers.authorization;
      const userId = await authenticateRequest(
        activePool,
        typeof authorization === 'string' ? authorization : undefined,
        config.allowDeletedUser === true ? { allowDeletedUser: true } : undefined,
      );
      limiter.consume(config.rateBucket ?? 'general', userId);
      bindRequestUser(request, userId);
    });

    registerCourseRoutes(api, {
      pool: activePool,
      objectStore,
      now,
      signedUrlSecret,
    });
    registerJobRoutes(api, {
      pool: activePool,
      quota,
      now,
      sseHeartbeatMs,
      ssePollMs,
      ...(options.jobRunner === undefined ? {} : { jobRunner: options.jobRunner }),
      trackStream: (cleanup) => {
        streamCleanups.add(cleanup);
      },
    });
    registerPlanRoutes(api, {
      pool: activePool,
      now,
    });
    registerLectureRoutes(api, {
      pool: activePool,
      quota,
      now,
      ...(options.lectureClient === undefined ? {} : { lectureClient: options.lectureClient }),
      ...(options.lectureGenerator === undefined
        ? {}
        : { lectureGenerator: options.lectureGenerator }),
      trackTask: (task) => {
        const tracked = task.finally(() => {
          backgroundTasks.delete(tracked);
        });
        backgroundTasks.add(tracked);
      },
    });
    registerAudioRoutes(api, {
      pool: activePool,
      objectStore,
      quota,
      now,
      signedUrlSecret,
      ...(options.ttsClient === undefined ? {} : { ttsClient: options.ttsClient }),
      ...(options.voiceProfiles === undefined ? {} : { voiceProfiles: options.voiceProfiles }),
      trackTask: (task) => {
        const tracked = task.finally(() => {
          backgroundTasks.delete(tracked);
        });
        backgroundTasks.add(tracked);
      },
    });
    registerDiagramRoutes(api, {
      pool: activePool,
      objectStore,
      quota,
      now,
      ...(options.diagramClient === undefined ? {} : { diagramClient: options.diagramClient }),
      ...(options.diagramGenerator === undefined
        ? {}
        : { diagramGenerator: options.diagramGenerator }),
      ...(options.diagramVariantsEnabled === undefined
        ? {}
        : { diagramVariantsEnabled: options.diagramVariantsEnabled }),
      trackTask: (task) => {
        const tracked = task.finally(() => {
          backgroundTasks.delete(tracked);
        });
        backgroundTasks.add(tracked);
      },
    });
    registerExportRoutes(api, {
      pool: activePool,
      objectStore,
      now,
    });
    registerDeleteRoutes(api, {
      pool: activePool,
      objectStore,
      now,
      ...(options.autoPurgeOnDelete === undefined
        ? {}
        : { autoPurgeOnDelete: options.autoPurgeOnDelete }),
      trackTask: (task) => {
        const tracked = task.finally(() => {
          backgroundTasks.delete(tracked);
        });
        backgroundTasks.add(tracked);
      },
    });
  });

  return app;
}

export interface DefaultIngestJobRunnerOptions {
  now?: () => Date;
  quota?: QuotaConfig;
  /** 传入 null 时显式禁用环境变量 TTS 兜底（供单测/离线场景使用） */
  ttsClient?: TTSClient | null;
  fetch?: typeof globalThis.fetch;
}

/** 仅在配置了 ARK_API_KEY / VOLC_TTS_API_KEY 时构造火山方舟 TTS 客户端。 */
export function createDefaultTtsClientFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): TTSClient | undefined {
  const apiKey = (env['ARK_API_KEY'] ?? env['VOLC_TTS_API_KEY'])?.trim() ?? '';
  if (apiKey === '') return undefined;
  const baseUrl = env['ARK_AUDIO_BASE_URL']?.trim() || DEFAULT_VOLCENGINE_BASE_URL;
  const model = env['ARK_AUDIO_MODEL']?.trim() || DEFAULT_VOLCENGINE_MODEL;
  const provider = createVolcengineProvider({ apiKey, baseUrl, model, timeoutMs: 300_000 });
  return new TTSClient({ primary: provider, timeoutMs: 300_000, maxAttempts: 2 });
}

export function createDefaultIngestJobRunner(
  pool: Pool,
  objectStore: ObjectStore,
  options: DefaultIngestJobRunnerOptions = {},
): (job: IngestJob) => Promise<void> {
  const now = options.now ?? (() => new Date());
  const quota = options.quota ?? quotaFromEnv();
  const activeTtsClient =
    options.ttsClient === null
      ? undefined
      : (options.ttsClient ?? createDefaultTtsClientFromEnv());
  const llmFetch = options.fetch ?? fetch;
  return async (job) => {
    const providerId =
      (process.env['LLM_PROVIDER']?.trim().toLowerCase() || 'dash') === 'deepseek'
        ? 'deepseek'
        : 'dash';
    const apiKey =
      providerId === 'deepseek'
        ? process.env['DEEPSEEK_API_KEY']?.trim() ?? ''
        : process.env['DASHSCOPE_API_KEY']?.trim() ?? '';
    const baseUrl =
      providerId === 'deepseek'
        ? process.env['DEEPSEEK_BASE_URL']?.trim() || 'https://api.deepseek.com'
        : process.env['DASHSCOPE_BASE_URL']?.trim() ||
          'https://dashscope.aliyuncs.com/compatible-mode/v1';
    const model =
      providerId === 'deepseek'
        ? process.env['DEEPSEEK_MODEL']?.trim() || 'deepseek-flash'
        : process.env['DASHSCOPE_REASONING_MODEL']?.trim() || 'qwen3.8-flash';
    const s4Model =
      providerId === 'deepseek'
        ? process.env['DEEPSEEK_S4_MODEL']?.trim() || model
        : process.env['DASHSCOPE_S4_MODEL']?.trim() || model;
    const s4CrossMode: 'top5' | 'recall_verify' =
      process.env['S4_CROSS_MODE'] === 'recall_verify' ? 'recall_verify' : 'top5';
    const parseEffort = (raw: string | undefined): ThinkingEffort | undefined => {
      const v = raw?.trim().toLowerCase();
      return v === 'off' || v === 'low' || v === 'medium' || v === 'high' || v === 'max'
        ? v
        : undefined;
    };
    const stageEffortOverrides: Partial<StageThinkingPolicy> = {};
    const globalEffortOverride = parseEffort(process.env['DEEPSEEK_REASONING_EFFORT']);
    const s3EffortOverride = parseEffort(process.env['DEEPSEEK_S3_REASONING_EFFORT']);
    const s4EffortOverride = parseEffort(process.env['DEEPSEEK_S4_REASONING_EFFORT']);
    if (globalEffortOverride !== undefined) {
      stageEffortOverrides.S3 = globalEffortOverride;
      stageEffortOverrides.S4 = globalEffortOverride;
    }
    if (s3EffortOverride !== undefined) stageEffortOverrides.S3 = s3EffortOverride;
    if (s4EffortOverride !== undefined) stageEffortOverrides.S4 = s4EffortOverride;
    const s4ReasoningEffort = stageEffortOverrides.S4 ?? DEFAULT_STAGE_THINKING_POLICY.S4;
    if (apiKey === '') {
      await withUserContext(pool, job.userId, async (client) => {
        await client.query("update public.jobs set status = 'failed' where id = $1", [job.jobId]);
        await client.query("update public.courses set status = 'failed' where id = $1", [
          job.courseId,
        ]);
        await appendEvent(client, job.jobId, 'stage', {
          stage: 'S1',
          status: 'failed',
          message: '服务端未配置 LLM API Key，无法启动导入管线。',
        });
      });
      throw new Error('MISSING_LLM_API_KEY');
    }
    const buildRoutes = (targetModel: string, override = false) => {
      const defaults = {
        LLM_FAST_PRIMARY: `${providerId}:${targetModel}`,
        LLM_FAST_FALLBACK: `${providerId}:${targetModel}`,
        LLM_REASONING_PRIMARY: `${providerId}:${targetModel}`,
        LLM_REASONING_FALLBACK: `${providerId}:${targetModel}`,
        LLM_VERIFY_PRIMARY: `${providerId}:${targetModel}`,
        LLM_VERIFY_FALLBACK: `${providerId}:${targetModel}`,
        LLM_VISION_PRIMARY: `${providerId}:${targetModel}`,
        LLM_VISION_FALLBACK: `${providerId}:${targetModel}`,
      };
      return routesFromEnv(
        override ? { ...process.env, ...defaults } : { ...defaults, ...process.env },
      );
    };
    const routes = overrideSafeRoutes();
    function overrideSafeRoutes() {
      return buildRoutes(model, true);
    }
    const disableThinking = process.env['DASHSCOPE_DISABLE_THINKING'] !== '0';
    const provider = chatProvider(baseUrl, apiKey, llmFetch, {
      providerKind: providerId,
      dashscopeDisableThinking: disableThinking,
    });
    const ledger = new PgLedger(pool, job.userId, { monthlyTokenLimit: quota.monthlyTokens, now });
    const courseBudget = new PreCallBudget({ maxTotalTokens: quota.monthlyTokens });
    const llmClient = new LLMClient(
      routes,
      { [providerId]: provider },
      ledger,
      undefined,
      {
        budgets: [courseBudget],
        stageEffortOverrides,
      },
    );
    const s4StageClient =
      s4Model === model
        ? undefined
        : new LLMClient(
            buildRoutes(s4Model, true),
            { [providerId]: provider },
            ledger,
            undefined,
            {
              budgets: [courseBudget],
              stageEffortOverrides,
            },
          );
    let lastStage = 'S1';
    const ttsModelLabel = process.env['ARK_AUDIO_MODEL']?.trim() || DEFAULT_VOLCENGINE_MODEL;
    const modelLabels: Record<string, string> = {
      default: `${providerId}:${model}`,
      S4: `${providerId}:${s4Model}${providerId === 'deepseek' ? `:${s4ReasoningEffort}` : ''}:${s4CrossMode}`,
      S10: activeTtsClient === undefined ? 'unconfigured' : `volcengine:${ttsModelLabel}`,
      S11: `${providerId}:${model}`,
    };
    const budgetChars = maxTtsCharsPerCourseFromEnv();
    try {
      await runCourseIngestJob(job, {
        pool,
        objectStore,
        llmClient,
        ...(s4StageClient === undefined ? {} : { s4StageClient }),
        s4CrossMode,
        modelLabels,
        ...(activeTtsClient === undefined
          ? {}
          : {
              onS10: async () => {
                const audio = await enqueueAudioBatch({
                  pool,
                  objectStore,
                  userId: job.userId,
                  courseId: job.courseId,
                  ttsClient: activeTtsClient,
                  budgetChars,
                  now,
                });
                const warnings: string[] = [];
                if (audio.failedNodeIds.length > 0) {
                  warnings.push(
                    `S10: ${audio.failedNodeIds.length} 个节点音频合成失败，已降级为无音频。`,
                  );
                }
                if (audio.skippedNodeIds.length > 0) {
                  warnings.push(
                    `S10: ${audio.skippedNodeIds.length} 个节点超出单课程 TTS 字符预算已跳过。`,
                  );
                }
                return {
                  status: audio.failedNodeIds.length > 0 ? 'degraded' : 'completed',
                  chars: audio.billedChars,
                  warnings,
                };
              },
            }),
        onS11: async ({ stageClient }) => {
          const lectureCount = await withUserContext(pool, job.userId, async (client) => {
            const res = await client.query<{ n: number }>(
              'select count(*)::int as n from public.lectures where course_id = $1',
              [job.courseId],
            );
            return res.rows[0]?.n ?? 0;
          });
          const targetCount = Math.min(DEFAULT_INITIAL_DIAGRAM_COUNT, Math.max(0, lectureCount));
          const handle = await enqueueDiagramBatch({
            pool,
            objectStore,
            userId: job.userId,
            courseId: job.courseId,
            count: targetCount,
            ...(stageClient === undefined ? {} : { diagramClient: stageClient }),
            now,
          });
          const res = await handle.done;
          const warnings: string[] = [];
          if (res.degradedCount > 0) {
            warnings.push(`S11: ${res.degradedCount} 个节点图表降级为对比表。`);
          }
          if (res.failedCount > 0) {
            warnings.push(`S11: ${res.failedCount} 个节点图表生成失败。`);
          }
          return {
            status: res.failedCount > 0 ? 'degraded' : 'completed',
            diagramCount: res.verifiedCount + res.degradedCount,
            degradedDiagramCount: res.degradedCount,
            warnings,
          };
        },
        onStepExecuted: (stepKey) => {
          lastStage = stepKey;
        },
        now,
        monthlyTokenLimit: quota.monthlyTokens,
      });
    } catch (error) {
      await withUserContext(pool, job.userId, async (client) => {
        await client.query("update public.jobs set status = 'failed' where id = $1", [job.jobId]);
        await appendEvent(client, job.jobId, 'stage', {
          stage: lastStage,
          status: 'failed',
          message: error instanceof Error ? error.message : '导入管线执行失败',
        });
      }).catch(() => {});
      throw error;
    }
  };
}

/** 仅在作为进程入口执行时启动监听；被 import 时不动。 */
async function main(): Promise<void> {
  const pool = new Pool({
    connectionString: process.env['DATABASE_URL'] ?? DEFAULT_LOCAL_DATABASE_URL,
  });
  const objectStore = createObjectStoreFromEnv();
  const quota = quotaFromEnv();
  const ttsClient = createDefaultTtsClientFromEnv();
  const app = buildServer({
    pool,
    objectStore,
    quota,
    ...(ttsClient === undefined ? {} : { ttsClient }),
    jobRunner: createDefaultIngestJobRunner(pool, objectStore, {
      quota,
      ...(ttsClient === undefined ? {} : { ttsClient }),
    }),
  });
  app.addHook('onClose', async () => {
    await pool.end();
  });
  const port = Number(process.env['PORT'] ?? 3000);
  const host = process.env['HOST'] ?? '0.0.0.0';
  await app.listen({ port, host });
  app.log.info({ schemaVersion: SCHEMA_VERSION }, 'examgraph api 已启动');
}

const isEntry =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntry) {
  main().catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
}
