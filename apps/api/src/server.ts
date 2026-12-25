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

import type { StageClient } from '@examgraph/agent';
import type { TTSClient } from '@examgraph/media';
import { SCHEMA_VERSION } from '@examgraph/schema';
import type { VoiceProfile } from '@examgraph/schema';

import { authenticateRequest, bindRequestUser } from './auth.js';
import {
  MAX_MULTIPART_BODY_BYTES,
  MAX_TEXT_BYTES,
  SSE_HEARTBEAT_MS,
  SSE_POLL_MS,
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
import { registerDiagramRoutes } from './routes/diagrams.js';
import type { DiagramGenerator } from './routes/diagrams.js';
import { registerExportRoutes } from './routes/export.js';
import { registerJobRoutes } from './routes/jobs.js';
import type { IngestJob } from './routes/jobs.js';
import { registerLectureRoutes } from './routes/lectures.js';
import type { LectureGenerator } from './routes/lectures.js';
import { registerPlanRoutes } from './routes/plans.js';
import { registerAudioRoutes } from './workers/tts.js';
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

/** 仅在作为进程入口执行时启动监听；被 import 时不动。 */
async function main(): Promise<void> {
  const app = buildServer();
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
