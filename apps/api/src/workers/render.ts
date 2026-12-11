/**
 * PARSE-08 —— 渲染 worker：经内部通道委托隔离的 LibreOffice 容器执行 soffice（§5.3 / §10.3）。
 *
 * 职责边界：
 * - 单并发：进程内信号量 + 跨进程锁（worker 可横向扩，见 `render-lock.ts`）；
 * - 90 s 超时中止 + 杀残留进程 + 清理本次临时目录；
 * - 产物写对象存储：`{courseId}/render/{docId}.pdf` 与按需页位图 `{courseId}/page/{docId}/{n}.webp`；
 * - 渲染失败只产出可定位的告警与诊断，**不丢弃已有解析文本**（AC4）。
 *
 * 容器调用与对象存储都可注入，单测不依赖真容器；`docker exec` 是本仓库既有的内部通道
 * （见 `docker/Dockerfile.libreoffice` 注释与 `scripts/verify-libreoffice.ts`）。
 */
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

import {
  RENDER_TIMEOUT_MS,
  RenderChannelError,
  needsPptxRender,
  pageBitmapKey,
  renderPdfKey,
  renderPptx,
} from '@examgraph/docparse';
import type {
  PageSize,
  PptxRenderChannel,
  PptxRenderOutput,
  PptxRenderRequest,
  RenderFailureCode,
  RenderPageMap,
  SlideOrder,
} from '@examgraph/docparse';
import type { DocDiagnostic, DocKind, DocPage } from '@examgraph/schema';

import type { RenderLock, RenderLockHandle } from './render-lock.js';

/** 页位图默认 144 dpi（2× 72 pt），足够前端原页视图 */
export const PAGE_BITMAP_DPI = 144;

const DEFAULT_MAX_BUFFER = 256 * 1024 * 1024;

// ---------------------------------------------------------------- 信号量

export interface Semaphore {
  readonly maxConcurrency: number;
  readonly active: number;
  readonly pending: number;
  /** 进程内观测到的峰值并发，用于取证（AC2） */
  readonly peakActive: number;
  run<T>(task: () => Promise<T>): Promise<T>;
}

export function createSemaphore(maxConcurrency: number): Semaphore {
  if (!Number.isInteger(maxConcurrency) || maxConcurrency < 1) {
    throw new RangeError(`信号量上限必须为正整数：${maxConcurrency}`);
  }

  let active = 0;
  let peak = 0;
  const queue: (() => void)[] = [];

  const release = (): void => {
    active -= 1;
    const next = queue.shift();
    if (next !== undefined) next();
  };

  return {
    maxConcurrency,
    get active(): number {
      return active;
    },
    get pending(): number {
      return queue.length;
    },
    get peakActive(): number {
      return peak;
    },
    run<T>(task: () => Promise<T>): Promise<T> {
      return new Promise<T>((resolve, reject) => {
        const start = (): void => {
          active += 1;
          if (active > peak) peak = active;
          let promise: Promise<T>;
          try {
            promise = task();
          } catch (err) {
            release();
            reject(err);
            return;
          }
          void promise.then(
            (value) => {
              release();
              resolve(value);
            },
            (err: unknown) => {
              release();
              reject(err);
            },
          );
        };

        if (active < maxConcurrency) start();
        else queue.push(start);
      });
    },
  };
}

/**
 * 进程内限流：减少同一进程对跨进程锁的争抢。
 * 真正的单并发由注入的 `RenderLock` 保证——worker 横向扩时多进程会并发驱动同一个容器（§10.3）。
 */
export const globalRenderSemaphore: Semaphore = createSemaphore(1);

// ---------------------------------------------------------------- 日志与 docker 通道

export interface RenderLogger {
  info(payload: Record<string, unknown>, message: string): void;
  warn(payload: Record<string, unknown>, message: string): void;
}

export interface DockerExecRequest {
  args: readonly string[];
  input?: Uint8Array;
  signal?: AbortSignal;
  maxBuffer?: number;
}

export interface DockerExecResult {
  stdout: string;
  stderr: string;
}

export type DockerExec = (request: DockerExecRequest) => Promise<DockerExecResult>;

export function createDockerExec(dockerBin = 'docker'): DockerExec {
  return ({ args, input, signal, maxBuffer }) =>
    new Promise<DockerExecResult>((resolve, reject) => {
      const child = spawn(dockerBin, [...args], { stdio: ['pipe', 'pipe', 'pipe'] });
      const limit = maxBuffer ?? DEFAULT_MAX_BUFFER;
      const out: Buffer[] = [];
      const errOut: Buffer[] = [];
      let outSize = 0;
      let errSize = 0;
      let settled = false;

      const fail = (error: Error): void => {
        if (settled) return;
        settled = true;
        child.kill('SIGKILL');
        reject(error);
      };

      child.stdout.on('data', (chunk: Buffer) => {
        outSize += chunk.byteLength;
        if (outSize > limit) {
          fail(new Error(`docker exec 输出超过上限 ${limit} 字节`));
          return;
        }
        out.push(chunk);
      });
      child.stderr.on('data', (chunk: Buffer) => {
        errSize += chunk.byteLength;
        if (errSize > limit) {
          fail(new Error(`docker exec 错误输出超过上限 ${limit} 字节`));
          return;
        }
        errOut.push(chunk);
      });
      child.stdin.on('error', () => {
        /* 容器提前退出时写入会 EPIPE，错误由 close 事件统一处理 */
      });
      child.on('error', (err) => fail(err));
      child.on('close', (code) => {
        if (settled) return;
        settled = true;
        const stdout = Buffer.concat(out).toString('utf8');
        const stderr = Buffer.concat(errOut).toString('utf8');
        if (code === 0) {
          resolve({ stdout, stderr });
          return;
        }
        const tail = (stderr.trim() || stdout.trim()).slice(-500);
        reject(new Error(`docker exec 失败（退出码 ${String(code)}）：${tail}`));
      });

      if (signal !== undefined) {
        if (signal.aborted) {
          fail(new Error('docker exec 已被取消'));
          return;
        }
        signal.addEventListener('abort', () => fail(new Error('docker exec 已被取消')), {
          once: true,
        });
      }

      if (input !== undefined) child.stdin.end(Buffer.from(input));
      else child.stdin.end();
    });
}

// ---------------------------------------------------------------- 容器内脚本

/**
 * 转换：stdin 落盘 → soffice 转 PDF（显式关闭隐藏页导出，使渲染页 = 可见页）。
 * 失败时把 soffice 日志尾部吐到 stderr，供 worker 告警定位。
 */
const CONVERT_SCRIPT = [
  'set -eu',
  'JOB="$1"',
  'SOFFICE="$2"',
  'FILTER="$3"',
  'mkdir -p "$JOB/out" "$JOB/p"',
  'cat > "$JOB/in.pptx"',
  'rc=0',
  '"$SOFFICE" --headless --norestore "-env:UserInstallation=file://$JOB/p" \\',
  '  --convert-to "$FILTER" "$JOB/in.pptx" --outdir "$JOB/out" >"$JOB/soffice.log" 2>&1 || rc=$?',
  'if [ "$rc" -ne 0 ]; then tail -n 20 "$JOB/soffice.log" >&2 || true; exit "$rc"; fi',
  'if [ ! -s "$JOB/out/in.pdf" ]; then echo "转换未产出 PDF" >&2; tail -n 20 "$JOB/soffice.log" >&2 || true; exit 4; fi',
].join('\n');

const PDFINFO_SCRIPT = ['set -eu', 'JOB="$1"', 'pdfinfo "$JOB/out/in.pdf"'].join('\n');

const PDF_BASE64_SCRIPT = ['set -eu', 'JOB="$1"', 'base64 "$JOB/out/in.pdf"'].join('\n');

const PAGE_BITMAP_SCRIPT = [
  'set -eu',
  'JOB="$1"',
  'PAGE="$2"',
  'DPI="$3"',
  'mkdir -p "$JOB"',
  'cat > "$JOB/in.pdf"',
  'pdftoppm -png -r "$DPI" -f "$PAGE" -l "$PAGE" -singlefile "$JOB/in.pdf" "$JOB/page" >/dev/null 2>&1',
  'cwebp -quiet "$JOB/page.png" -o "$JOB/page.webp"',
  'test -s "$JOB/page.webp"',
].join('\n');

const PAGE_BITMAP_BASE64_SCRIPT = ['set -eu', 'JOB="$1"', 'base64 "$JOB/page.webp"'].join('\n');

/**
 * 清理：杀光命令行里带本次临时目录的进程（容器内没有 pkill/ps，改扫 /proc），
 * 再删掉临时目录。`$$` 是清理脚本自己，必须跳过。
 */
const CLEANUP_SCRIPT = [
  'set -eu',
  'JOB="$1"',
  'for d in /proc/[0-9]*; do',
  '  p=${d#/proc/}',
  '  if [ "$p" != "$$" ]; then',
  '    c=$(tr \'\\0\' \' \' < "$d/cmdline" 2>/dev/null || true)',
  '    case "$c" in',
  '      *"$JOB"*) kill -9 "$p" 2>/dev/null || true ;;',
  '    esac',
  '  fi',
  'done',
  'rm -rf "$JOB"',
].join('\n');

const CONTAINER_UNAVAILABLE =
  /Cannot connect to the Docker daemon|No such container|is not running|docker: not found|ENOENT|permission denied while trying to connect/i;

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function classifyExecError(err: unknown): RenderChannelError {
  if (err instanceof RenderChannelError) return err;
  const message = messageOf(err);
  if (CONTAINER_UNAVAILABLE.test(message)) {
    return new RenderChannelError('container_unavailable', `LibreOffice 容器不可用：${message}`);
  }
  return new RenderChannelError('conversion_failed', message);
}

function parsePdfInfo(text: string): { pageCount: number; pageSize: PageSize } | undefined {
  const pages = /^Pages:\s+(\d+)\s*$/m.exec(text);
  const size = /^Page size:\s+([\d.]+) x ([\d.]+) pts/m.exec(text);
  if (pages === null || size === null) return undefined;
  const pageCount = Number(pages[1]);
  const width = Number(size[1]);
  const height = Number(size[2]);
  if (!Number.isInteger(pageCount) || pageCount < 1) return undefined;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return undefined;
  }
  return { pageCount, pageSize: { width, height } };
}

// ---------------------------------------------------------------- LibreOffice 通道

export interface LibreOfficeChannelOptions {
  /** 容器名；缺省读 `LIBREOFFICE_CONTAINER`，再缺省 `examgraph-libreoffice` */
  container?: string;
  /** 容器内交换目录，缺省 `/work` */
  workRoot?: string;
  sofficePath?: string;
  semaphore?: Semaphore;
  /**
   * 跨进程互斥锁（必填）：worker 可横向扩（§10.3），进程级信号量挡不住多进程
   * 同时驱动同一个 LibreOffice 容器，单并发必须由它保证。
   */
  lock: RenderLock;
  /** 等待锁的上限（毫秒）；缺省一直等到取得或被取消 */
  lockTimeoutMs?: number;
  timeoutMs?: number;
  dpi?: number;
  /** 是否导出隐藏页；缺省 false，使渲染页与可见页一一对应（D2-6） */
  exportHiddenSlides?: boolean;
  exec?: DockerExec;
  logger?: RenderLogger;
}

export interface PageBitmapRequest {
  pdf: Uint8Array;
  /** 渲染 PDF 页号（1-based） */
  page: number;
  dpi?: number;
  timeoutMs?: number;
}

export interface LibreOfficeChannel extends PptxRenderChannel {
  renderPageBitmap(request: PageBitmapRequest): Promise<Uint8Array>;
}

export function createLibreOfficeChannel(options: LibreOfficeChannelOptions): LibreOfficeChannel {
  const container =
    options.container ?? process.env['LIBREOFFICE_CONTAINER'] ?? 'examgraph-libreoffice';
  const workRoot = options.workRoot ?? '/work';
  const sofficePath = options.sofficePath ?? 'soffice';
  const semaphore = options.semaphore ?? globalRenderSemaphore;
  const lock = options.lock;
  if (lock === undefined) {
    throw new TypeError('createLibreOfficeChannel 需要跨进程锁 lock（§10.3 单并发）');
  }
  const lockTimeoutMs = options.lockTimeoutMs;
  const defaultTimeoutMs = options.timeoutMs ?? RENDER_TIMEOUT_MS;
  const defaultDpi = options.dpi ?? PAGE_BITMAP_DPI;
  const exportHiddenSlides = options.exportHiddenSlides ?? false;
  const exec = options.exec ?? createDockerExec();
  const logger = options.logger;
  const filter = `pdf:impress_pdf_Export:{"ExportHiddenSlides":{"type":"boolean","value":"${
    exportHiddenSlides ? 'true' : 'false'
  }"}}`;

  const cleanup = async (jobDir: string): Promise<void> => {
    await exec({ args: ['exec', container, 'sh', '-c', CLEANUP_SCRIPT, 'sh', jobDir] });
  };

  interface RenderJob<T> {
    kind: 'convert' | 'page_bitmap';
    timeoutMs: number;
    signal?: AbortSignal;
    run: (jobDir: string, signal: AbortSignal) => Promise<T>;
  }

  /** 持锁执行：超时中止 → 清理（杀进程 + 删临时目录）→ 分类错误 */
  const runLocked = async <T>(job: RenderJob<T>, lockWaitMs: number): Promise<T> => {
    const jobId = randomUUID();
    const jobDir = `${workRoot}/${jobId}`;
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, job.timeoutMs);
    const external = job.signal;
    const onExternalAbort = (): void => controller.abort();
    external?.addEventListener('abort', onExternalAbort, { once: true });
    const startedAt = Date.now();

    logger?.info(
      {
        event: 'libreoffice_job_start',
        kind: job.kind,
        jobId,
        timeoutMs: job.timeoutMs,
        lockWaitMs,
        active: semaphore.active,
        pending: semaphore.pending,
        peakActive: semaphore.peakActive,
      },
      'LibreOffice 任务开始',
    );

    try {
      return await job.run(jobDir, controller.signal);
    } catch (err) {
      if (timedOut) {
        throw new RenderChannelError(
          'timeout',
          `${job.kind === 'convert' ? 'PPTX → PDF 转换' : '页位图渲染'}超过 ${job.timeoutMs} ms 已终止`,
        );
      }
      if (external?.aborted === true) {
        throw new RenderChannelError('conversion_failed', '渲染被调用方取消');
      }
      throw classifyExecError(err);
    } finally {
      clearTimeout(timer);
      external?.removeEventListener('abort', onExternalAbort);
      try {
        await cleanup(jobDir);
      } catch (err) {
        logger?.warn(
          {
            event: 'libreoffice_cleanup_failed',
            jobId,
            jobDir,
            reason: messageOf(err),
          },
          'LibreOffice 临时目录清理失败',
        );
      }
      logger?.info(
        {
          event: 'libreoffice_job_end',
          kind: job.kind,
          jobId,
          durationMs: Date.now() - startedAt,
          active: semaphore.active,
          peakActive: semaphore.peakActive,
        },
        'LibreOffice 任务结束',
      );
    }
  };

  /**
   * 进程内限流 + 跨进程锁：锁覆盖转换与清理全过程，清理期间其他进程也不能启动新作业。
   * 等待锁的时间不计入 90 s 转换超时。
   */
  const runJob = <T>(job: RenderJob<T>): Promise<T> =>
    semaphore.run(async () => {
      const lockStartedAt = Date.now();
      let handle: RenderLockHandle;
      try {
        handle = await lock.acquire({
          ...(job.signal !== undefined ? { signal: job.signal } : {}),
          ...(lockTimeoutMs !== undefined ? { timeoutMs: lockTimeoutMs } : {}),
        });
      } catch (err) {
        if (job.signal?.aborted === true) {
          throw new RenderChannelError('conversion_failed', '渲染被调用方取消');
        }
        throw new RenderChannelError('conversion_failed', `无法取得渲染锁：${messageOf(err)}`);
      }
      try {
        return await runLocked(job, Date.now() - lockStartedAt);
      } finally {
        try {
          await handle.release();
        } catch (err) {
          logger?.warn(
            { event: 'libreoffice_lock_release_failed', reason: messageOf(err) },
            '渲染锁释放失败',
          );
        }
      }
    });

  return {
    async convert(request: PptxRenderRequest): Promise<PptxRenderOutput> {
      const timeoutMs = request.timeoutMs ?? defaultTimeoutMs;
      return runJob({
        kind: 'convert',
        timeoutMs,
        ...(request.signal !== undefined ? { signal: request.signal } : {}),
        run: async (jobDir, signal) => {
          await exec({
            args: ['exec', '-i', container, 'sh', '-c', CONVERT_SCRIPT, 'sh', jobDir, sofficePath, filter],
            input: request.bytes,
            signal,
          });
          const info = await exec({
            args: ['exec', container, 'sh', '-c', PDFINFO_SCRIPT, 'sh', jobDir],
            signal,
          });
          const parsed = parsePdfInfo(info.stdout);
          if (parsed === undefined) {
            throw new RenderChannelError(
              'conversion_failed',
              `无法解析 pdfinfo 输出：${info.stdout.slice(0, 200)}`,
            );
          }
          const encoded = await exec({
            args: ['exec', container, 'sh', '-c', PDF_BASE64_SCRIPT, 'sh', jobDir],
            signal,
          });
          return {
            pdf: new Uint8Array(Buffer.from(encoded.stdout, 'base64')),
            pageCount: parsed.pageCount,
            pageSize: parsed.pageSize,
          };
        },
      });
    },

    async renderPageBitmap(request: PageBitmapRequest): Promise<Uint8Array> {
      const dpi = request.dpi ?? defaultDpi;
      const timeoutMs = request.timeoutMs ?? defaultTimeoutMs;
      return runJob({
        kind: 'page_bitmap',
        timeoutMs,
        run: async (jobDir, signal) => {
          await exec({
            args: [
              'exec',
              '-i',
              container,
              'sh',
              '-c',
              PAGE_BITMAP_SCRIPT,
              'sh',
              jobDir,
              String(request.page),
              String(dpi),
            ],
            input: request.pdf,
            signal,
          });
          const encoded = await exec({
            args: ['exec', container, 'sh', '-c', PAGE_BITMAP_BASE64_SCRIPT, 'sh', jobDir],
            signal,
          });
          return new Uint8Array(Buffer.from(encoded.stdout, 'base64'));
        },
      });
    },
  };
}

// ---------------------------------------------------------------- 对象存储

export interface ObjectStorage {
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  get(key: string): Promise<Uint8Array>;
  exists(key: string): Promise<boolean>;
}

export interface S3StorageConfig {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  region?: string;
  /** 本地 SILO / MinIO 走 path-style；缺省 true */
  forcePathStyle?: boolean;
}

/** S3 兼容对象存储（本地 SILO，生产 Cloudflare R2，§10.3） */
export function createS3ObjectStorage(config: S3StorageConfig): ObjectStorage {
  const client = new S3Client({
    endpoint: config.endpoint,
    region: config.region ?? 'us-east-1',
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    forcePathStyle: config.forcePathStyle ?? true,
  });
  const bucket = config.bucket;

  return {
    async put(key, bytes, contentType) {
      await client.send(
        new PutObjectCommand({ Bucket: bucket, Key: key, Body: bytes, ContentType: contentType }),
      );
    },
    async get(key) {
      const res = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
      if (res.Body === undefined) throw new Error(`对象无内容：${key}`);
      return new Uint8Array(await res.Body.transformToByteArray());
    },
    async exists(key) {
      try {
        await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
        return true;
      } catch (err) {
        const meta = (err as { $metadata?: { httpStatusCode?: number } }).$metadata;
        const name = (err as { name?: string }).name ?? '';
        if (name === 'NotFound' || name === 'NoSuchKey' || meta?.httpStatusCode === 404) {
          return false;
        }
        throw err;
      }
    },
  };
}

// ---------------------------------------------------------------- 文档级编排

export interface RenderDocumentInput {
  courseId: string;
  docId: string;
  kind: DocKind;
  bytes: Uint8Array;
  /** 已解析的原文页：渲染失败时原样返回，后续阶段照常消费（AC4） */
  pages: readonly DocPage[];
  order?: SlideOrder;
  storage: ObjectStorage;
  channel: PptxRenderChannel;
  logger?: RenderLogger;
  timeoutMs?: number;
}

export interface RenderDocumentResult {
  courseId: string;
  docId: string;
  kind: DocKind;
  status: 'converted' | 'native_pdf' | 'failed';
  /** 渲染 PDF 的对象存储键；没有可用 PDF 时为 null */
  pdfKey: string | null;
  /** D2-6 可见页 → 渲染页映射；未渲染或不可用时为 null */
  pageMap: RenderPageMap | null;
  /** 渲染 PDF 页数；未渲染时为 0 */
  pageCount: number;
  /** 渲染 PDF 首页尺寸（pt）；未渲染时缺省 */
  pageSize?: PageSize;
  layoutMismatch: boolean;
  diagnostics: DocDiagnostic[];
  warnings: string[];
  durationMs: number;
  pages: readonly DocPage[];
  error?: { code: RenderFailureCode; message: string };
}

/** 渲染一份文档：原生 PDF 直接旁路；PPTX 转换后写对象存储，失败只降级不抛错 */
export async function renderDocument(input: RenderDocumentInput): Promise<RenderDocumentResult> {
  const base = {
    courseId: input.courseId,
    docId: input.docId,
    kind: input.kind,
    pages: input.pages,
  };

  if (!needsPptxRender(input.kind)) {
    return {
      ...base,
      status: 'native_pdf',
      pdfKey: null,
      pageMap: null,
      pageCount: 0,
      layoutMismatch: false,
      diagnostics: [],
      warnings: [],
      durationMs: 0,
    };
  }

  const result = await renderPptx({
    bytes: input.bytes,
    channel: input.channel,
    ...(input.order !== undefined ? { order: input.order } : {}),
    ...(input.timeoutMs !== undefined ? { timeoutMs: input.timeoutMs } : {}),
  });

  if (result.status === 'failed' || result.pdf === undefined) {
    input.logger?.warn(
      {
        event: 'pptx_render_failed',
        courseId: input.courseId,
        docId: input.docId,
        code: result.error?.code ?? 'conversion_failed',
        message: result.error?.message ?? '',
        durationMs: result.durationMs,
      },
      'PPTX 渲染失败，仅交付原文证据',
    );
    return {
      ...base,
      status: 'failed',
      pdfKey: null,
      pageMap: result.pageMap,
      pageCount: result.pageCount,
      layoutMismatch: false,
      diagnostics: result.diagnostics,
      warnings: result.warnings,
      durationMs: result.durationMs,
      ...(result.error !== undefined ? { error: result.error } : {}),
    };
  }

  const pdfKey = renderPdfKey(input.courseId, input.docId);
  await input.storage.put(pdfKey, result.pdf, 'application/pdf');
  input.logger?.info(
    {
      event: 'pptx_render_ok',
      courseId: input.courseId,
      docId: input.docId,
      pdfKey,
      pageCount: result.pageCount,
      layoutMismatch: result.layoutMismatch,
      durationMs: result.durationMs,
    },
    'PPTX 渲染完成',
  );

  return {
    ...base,
    status: 'converted',
    pdfKey,
    pageMap: result.pageMap,
    pageCount: result.pageCount,
    ...(result.pageSize !== undefined ? { pageSize: result.pageSize } : {}),
    layoutMismatch: result.layoutMismatch,
    diagnostics: result.diagnostics,
    warnings: result.warnings,
    durationMs: result.durationMs,
  };
}

export interface EnsurePageBitmapInput {
  courseId: string;
  docId: string;
  /** 渲染 PDF 页号（可见页须先经 `toRenderedPage` 换算） */
  page: number;
  storage: ObjectStorage;
  channel: LibreOfficeChannel;
  dpi?: number;
  timeoutMs?: number;
}

export interface PageBitmapResult {
  key: string;
  bytes: Uint8Array;
  /** true 表示命中缓存，未重新渲染 */
  cached: boolean;
}

/** 按需生成页位图并缓存到 `{courseId}/page/{docId}/{n}.webp` */
export async function ensurePageBitmap(input: EnsurePageBitmapInput): Promise<PageBitmapResult> {
  const key = pageBitmapKey(input.courseId, input.docId, input.page);
  if (await input.storage.exists(key)) {
    return { key, bytes: await input.storage.get(key), cached: true };
  }

  const pdf = await input.storage.get(renderPdfKey(input.courseId, input.docId));
  const bytes = await input.channel.renderPageBitmap({
    pdf,
    page: input.page,
    ...(input.dpi !== undefined ? { dpi: input.dpi } : {}),
    ...(input.timeoutMs !== undefined ? { timeoutMs: input.timeoutMs } : {}),
  });
  await input.storage.put(key, bytes, 'image/webp');
  return { key, bytes, cached: false };
}
