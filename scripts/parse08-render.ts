/**
 * PARSE-08 取证脚本：真实 LibreOffice 容器 + 真实对象存储 + 真实 Postgres 跨进程锁跑 AC1–AC4。
 *
 * 用法：pnpm parse08:render
 * 前置：docker compose 起好 libreoffice / SILO / Postgres；容器名可用 LIBREOFFICE_CONTAINER 覆盖。
 * 必需环境变量（本地写 .env.local，参考 .env.example）：
 * DATABASE_URL、S3_ENDPOINT、SILO_BUCKET、S3_ACCESS_KEY_ID、S3_SECRET_ACCESS_KEY。
 * 缺任一项直接报错，不回落任何默认值（密钥只走环境变量）。
 *
 * 口径（2026-12-10 负责人裁决）：
 * - AC1 取 manifest 全部 PPTX 并补独立授权 PPTX 至 8 份（`samples` 的 4 份 + `supplementalPptx` 的 4 份）；
 *   原生 PDF 走旁路，不计入转换次数。
 * - AC2 除本进程同时提交 5 个任务外，另起一个子进程再提交 5 个，验证跨进程锁把并发压到 1
 *   （进程级信号量挡不住多进程，见 §10.3）。
 */
import { execFile, execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import {
  createLibreOfficeChannel,
  createS3ObjectStorage,
  ensurePageBitmap,
  globalRenderSemaphore,
  renderDocument,
} from '../apps/api/src/workers/render.js';
import type { ObjectStorage, RenderLogger } from '../apps/api/src/workers/render.js';
import { createPgRenderLock } from '../apps/api/src/workers/render-lock.js';
import { markDocLayoutMismatch, parsePptx, renderPdfKey } from '../packages/docparse/src/index.js';
import { loadEnv } from './lib/env.js';

const execFileAsync = promisify(execFile);

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const FIXTURES = join(REPO_ROOT, 'data', 'fixtures', 'pptx');
const env = loadEnv();
const isChild = process.argv.includes('--child-batch');

function requireEnv(name: string): string {
  const value = env[name];
  if (value === undefined || value === '') {
    throw new Error(`缺少环境变量 ${name}（本地写入 .env.local，参考 .env.example）`);
  }
  return value;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

const container = env['LIBREOFFICE_CONTAINER'] ?? 'examgraph-libreoffice';
/** 每次运行用独立前缀，避免命中上一轮留在对象存储里的渲染产物与位图缓存 */
const courseId = `parse08-evidence-${Date.now()}`;

const storage = createS3ObjectStorage({
  endpoint: requireEnv('S3_ENDPOINT'),
  bucket: requireEnv('SILO_BUCKET'),
  accessKeyId: requireEnv('S3_ACCESS_KEY_ID'),
  secretAccessKey: requireEnv('S3_SECRET_ACCESS_KEY'),
});

const pgLock = createPgRenderLock({ connectionString: requireEnv('DATABASE_URL') });

let allPass = true;
const check = (name: string, pass: boolean, detail = ''): void => {
  if (!pass) allPass = false;
  console.log(`  ${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  ${detail}` : ''}`);
};

interface JobInterval {
  jobId: string;
  kind: string;
  start: number;
  end: number;
}

interface Tracker {
  logger: RenderLogger;
  intervals: JobInterval[];
  convertJobs: () => number;
}

function createTracker(
  sink: (line: string) => void,
  onEvent?: (event: 'libreoffice_job_start' | 'libreoffice_job_end', jobId: string, kind: string, at: number) => void,
): Tracker {
  const intervals: JobInterval[] = [];
  const openJobs = new Map<string, { start: number; kind: string }>();
  let convertJobs = 0;

  const logger: RenderLogger = {
    info(payload, message) {
      sink(`  [log] ${message} ${JSON.stringify(payload)}`);
      const jobId = typeof payload['jobId'] === 'string' ? payload['jobId'] : undefined;
      const event = payload['event'];
      if (jobId === undefined) return;
      if (event === 'libreoffice_job_start') {
        const kind = String(payload['kind'] ?? '');
        openJobs.set(jobId, { start: Date.now(), kind });
        if (kind === 'convert') convertJobs += 1;
        onEvent?.('libreoffice_job_start', jobId, kind, Date.now());
      } else if (event === 'libreoffice_job_end') {
        const open = openJobs.get(jobId);
        if (open !== undefined) {
          intervals.push({ jobId, kind: open.kind, start: open.start, end: Date.now() });
          openJobs.delete(jobId);
        }
        onEvent?.('libreoffice_job_end', jobId, String(payload['kind'] ?? ''), Date.now());
      }
    },
    warn(payload, message) {
      sink(`  [warn] ${message} ${JSON.stringify(payload)}`);
    },
  };

  return { logger, intervals, convertJobs: () => convertJobs };
}

function maxConcurrency(batch: readonly JobInterval[]): number {
  const events = batch.flatMap((job) => [
    { at: job.start, delta: 1 },
    { at: job.end, delta: -1 },
  ]);
  events.sort((a, b) => a.at - b.at || a.delta - b.delta);
  let running = 0;
  let peak = 0;
  for (const event of events) {
    running += event.delta;
    if (running > peak) peak = running;
  }
  return peak;
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

interface ManifestSample {
  slug: string;
  file: string;
  format: string;
}

const manifest = JSON.parse(readFileSync(join(FIXTURES, 'manifest.json'), 'utf8')) as {
  samples: ManifestSample[];
  supplementalPptx?: ManifestSample[];
};
const present = [...manifest.samples, ...(manifest.supplementalPptx ?? [])].filter((sample) =>
  existsSync(join(FIXTURES, sample.file)),
);
const pptxSamples = present.filter((sample) => sample.format === 'pptx');
const pdfSamples = present.filter((sample) => sample.format === 'pdf');

/** 容器内独立采样：扫 /proc 的 cmdline，取仍在跑的本次作业目录（UUID） */
const SAMPLE_SCRIPT = [
  'set -eu',
  'for d in /proc/[0-9]*; do',
  '  p=${d#/proc/}',
  '  if [ "$p" != "$$" ]; then',
  '    tr \'\\0\' \' \' < "$d/cmdline" 2>/dev/null || true',
  '    echo',
  '  fi',
  'done',
].join('\n');

const JOB_DIR_PATTERN = /\/work\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/g;

async function sampleJobIds(): Promise<Set<string>> {
  const result = (await execFileAsync('docker', ['exec', container, 'sh', '-c', SAMPLE_SCRIPT], {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  })) as { stdout: string };
  const ids = new Set<string>();
  for (const match of result.stdout.matchAll(JOB_DIR_PATTERN)) {
    const id = match[1];
    if (id !== undefined) ids.add(id);
  }
  return ids;
}

// ------------------------------------------------------------------ 子进程：只跑并发批次
if (isChild) {
  const tracker = createTracker(
    (line) => console.log(line),
    (event, jobId, kind, at) => {
      console.log(`@@INTERVAL ${JSON.stringify({ event, jobId, kind, at })}`);
    },
  );
  const childChannel = createLibreOfficeChannel({
    container,
    logger: tracker.logger,
    lock: pgLock.lock,
  });
  const noopStorage: ObjectStorage = {
    async put() {
      /* 子进程只验证并发，不写对象存储 */
    },
    async get() {
      throw new Error('子进程不读对象存储');
    },
    async exists() {
      return false;
    },
  };

  console.log(`@@WINDOW ${JSON.stringify({ phase: 'start', at: Date.now() })}`);
  await Promise.all(
    pptxSamples.slice(0, 5).map(async (sample) => {
      const bytes = new Uint8Array(readFileSync(join(FIXTURES, sample.file)));
      const parsed = parsePptx(bytes, { docId: sample.slug });
      await renderDocument({
        courseId: `${courseId}-child`,
        docId: sample.slug,
        kind: 'pptx',
        bytes,
        pages: parsed.pages,
        order: parsed.order,
        storage: noopStorage,
        channel: childChannel,
        logger: tracker.logger,
      });
    }),
  );
  console.log(`@@WINDOW ${JSON.stringify({ phase: 'end', at: Date.now() })}`);
  await pgLock.close();
  process.exit(0);
}

// ------------------------------------------------------------------ 父进程
const tracker = createTracker((line) => console.log(line));
const logger = tracker.logger;
const intervals = tracker.intervals;
const convertJobs = tracker.convertJobs;

const channel = createLibreOfficeChannel({ container, logger, lock: pgLock.lock });

// ------------------------------------------------------------------ AC1
console.log('== AC1：manifest 全部 PPTX + 独立授权补充共 8 份真实转换（每份 < 90 s）+ 原生 PDF 旁路 ==');
console.log(`  容器=${container} 课程前缀=${courseId} PPTX 份数=${pptxSamples.length}`);
check('可转换 PPTX 恰为 8 份', pptxSamples.length === 8, `count=${pptxSamples.length}`);

interface DocMetaLike {
  docId: string;
  name: string;
  kind: 'pptx' | 'pdf' | 'image';
  pages: number;
  sha256: string;
  layoutMismatch: boolean;
}

const digests = new Set<string>();
let docs: DocMetaLike[] = [];
for (const sample of pptxSamples) {
  const bytes = new Uint8Array(readFileSync(join(FIXTURES, sample.file)));
  digests.add(sha256(bytes));
  const parsed = parsePptx(bytes, { docId: sample.slug });
  const result = await renderDocument({
    courseId,
    docId: sample.slug,
    kind: 'pptx',
    bytes,
    pages: parsed.pages,
    order: parsed.order,
    storage,
    channel,
    logger,
  });
  const stored = result.pdfKey === null ? new Uint8Array() : await storage.get(result.pdfKey);
  const header = Buffer.from(stored.subarray(0, 5)).toString('latin1');
  console.log(
    `  ${sample.slug}: status=${result.status} durationMs=${result.durationMs} ` +
      `pdfBytes=${stored.byteLength} pageCount=${result.pageCount} ` +
      `pageSize=${result.pageSize === undefined ? '-' : `${result.pageSize.width}x${result.pageSize.height}`} ` +
      `layoutMismatch=${result.layoutMismatch} pageMap=${result.pageMap?.kind ?? 'null'} pdfKey=${result.pdfKey}`,
  );
  check(
    `${sample.slug} 转换成功且耗时 < 90 s`,
    result.status === 'converted' && result.durationMs < 90_000,
    `durationMs=${result.durationMs}`,
  );
  check(
    `${sample.slug} 产物非空且为 PDF`,
    stored.byteLength > 0 && header === '%PDF-',
    `bytes=${stored.byteLength} header=${header}`,
  );

  docs = markDocLayoutMismatch(
    [
      ...docs,
      {
        docId: sample.slug,
        name: sample.file,
        kind: 'pptx',
        pages: parsed.pages.length,
        sha256: sha256(bytes),
        layoutMismatch: false,
      },
    ],
    sample.slug,
    result.layoutMismatch,
  );
}

check(
  '8 份 PPTX 互不相同（sha256 去重）',
  digests.size === pptxSamples.length,
  `distinct=${digests.size}`,
);
console.log(
  `  写回 CourseGraph.docs[].layoutMismatch：${JSON.stringify(docs.map((doc) => ({ docId: doc.docId, layoutMismatch: doc.layoutMismatch })))}`,
);
check('layoutMismatch 已写回目标文档', docs.length === pptxSamples.length);

const convertsAfterAc1 = convertJobs();
for (const sample of pdfSamples) {
  const bytes = new Uint8Array(readFileSync(join(FIXTURES, sample.file)));
  const result = await renderDocument({
    courseId,
    docId: sample.slug,
    kind: 'pdf',
    bytes,
    pages: [],
    storage,
    channel,
    logger,
  });
  console.log(
    `  ${sample.slug}: status=${result.status} pdfKey=${result.pdfKey} 转换次数增量=${convertJobs() - convertsAfterAc1}`,
  );
  check(`${sample.slug} 原生 PDF 直接使用`, result.status === 'native_pdf' && result.pdfKey === null);
}
check('原生 PDF 旁路未触发任何转换', convertJobs() === convertsAfterAc1, `convertJobs=${convertJobs()}`);
console.log(`  实际转换份数=${pptxSamples.length}`);

// ------------------------------------------------------------------ AC2
console.log('\n== AC2：并发请求被串行化（本进程 5 个 + 另一进程 5 个，跨进程锁）==');
const batchSamples = pptxSamples.slice(0, 5);
const childExpected = Math.min(5, pptxSamples.length);
const intervalsBeforeAc2 = intervals.length;
const sampling = { active: true, max: 0, samples: 0, ids: new Set<string>() };

const sampler = (async (): Promise<void> => {
  while (sampling.active) {
    try {
      const ids = await sampleJobIds();
      sampling.samples += 1;
      sampling.max = Math.max(sampling.max, ids.size);
      for (const id of ids) sampling.ids.add(id);
    } catch {
      /* 采样失败不参与判定 */
    }
    await sleep(200);
  }
})();

const child = spawn(
  process.execPath,
  ['--import', 'tsx', fileURLToPath(import.meta.url), '--child-batch'],
  {
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      LIBREOFFICE_CONTAINER: container,
      DATABASE_URL: requireEnv('DATABASE_URL'),
      S3_ENDPOINT: requireEnv('S3_ENDPOINT'),
      SILO_BUCKET: requireEnv('SILO_BUCKET'),
      S3_ACCESS_KEY_ID: requireEnv('S3_ACCESS_KEY_ID'),
      S3_SECRET_ACCESS_KEY: requireEnv('S3_SECRET_ACCESS_KEY'),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  },
);
let childOut = '';
child.stdout.setEncoding('utf8');
child.stdout.on('data', (chunk: string) => {
  childOut += chunk;
});
child.stderr.setEncoding('utf8');
child.stderr.on('data', (chunk: string) => {
  childOut += chunk;
});
const childExit = new Promise<number | null>((resolveExit) => {
  child.on('close', (code) => resolveExit(code));
});

const parentBatch = Promise.all(
  batchSamples.map(async (sample) => {
    const bytes = new Uint8Array(readFileSync(join(FIXTURES, sample.file)));
    const parsed = parsePptx(bytes, { docId: sample.slug });
    await renderDocument({
      courseId,
      docId: sample.slug,
      kind: 'pptx',
      bytes,
      pages: parsed.pages,
      order: parsed.order,
      storage,
      channel,
      logger,
    });
  }),
);

const [childCode] = await Promise.all([childExit, parentBatch]);
sampling.active = false;
await sampler;

const childIntervals: JobInterval[] = [];
const childOpen = new Map<string, { start: number; kind: string }>();
const childWindow: { start?: number; end?: number } = {};
for (const line of childOut.split('\n')) {
  if (line.startsWith('@@INTERVAL ')) {
    const payload = JSON.parse(line.slice('@@INTERVAL '.length)) as {
      event: string;
      jobId: string;
      kind: string;
      at: number;
    };
    if (payload.event === 'libreoffice_job_start') {
      childOpen.set(payload.jobId, { start: payload.at, kind: payload.kind });
    } else {
      const open = childOpen.get(payload.jobId);
      if (open !== undefined) {
        childIntervals.push({
          jobId: payload.jobId,
          kind: open.kind,
          start: open.start,
          end: payload.at,
        });
        childOpen.delete(payload.jobId);
      }
    }
  } else if (line.startsWith('@@WINDOW ')) {
    const payload = JSON.parse(line.slice('@@WINDOW '.length)) as { phase: string; at: number };
    if (payload.phase === 'start') childWindow.start = payload.at;
    else childWindow.end = payload.at;
  }
}

const parentBatchIntervals = intervals.slice(intervalsBeforeAc2);
const allIntervals = [...parentBatchIntervals, ...childIntervals];
const observedPeak = maxConcurrency(allIntervals);
const parentStart = Math.min(...parentBatchIntervals.map((job) => job.start));
const parentEnd = Math.max(...parentBatchIntervals.map((job) => job.end));
const overlapMs =
  childWindow.start !== undefined && childWindow.end !== undefined
    ? Math.min(parentEnd, childWindow.end) - Math.max(parentStart, childWindow.start)
    : 0;
const knownIds = new Set(allIntervals.map((job) => job.jobId));
const foreignIds = [...sampling.ids].filter((id) => !knownIds.has(id));

console.log(
  `  本进程区间数=${parentBatchIntervals.length} 子进程区间数=${childIntervals.length} 子进程退出码=${String(childCode)} ` +
    `合并最大并发=${observedPeak} 两进程重叠=${overlapMs} ms ` +
    `容器采样次数=${sampling.samples} 采样最大同时作业数=${sampling.max} 采样到的作业数=${sampling.ids.size}`,
);
check('本进程 5 个任务全部完成', parentBatchIntervals.length === batchSamples.length);
check(
  `子进程 ${childExpected} 个任务全部完成`,
  childIntervals.length === childExpected && childCode === 0,
  `childExit=${String(childCode)}`,
);
check('两进程时间窗确有重叠（并发压力真实存在）', overlapMs > 0, `overlapMs=${overlapMs}`);
check('合并日志的最大并发为 1', observedPeak === 1, `peak=${observedPeak}`);
check(
  '容器侧独立采样：任一时刻最多 1 个作业在跑',
  sampling.samples > 0 && sampling.max === 1,
  `samples=${sampling.samples} max=${sampling.max}`,
);
check('采样到的作业全部属于本次两进程', foreignIds.length === 0, `foreign=${foreignIds.length}`);
check('进程内信号量峰值仍为 1', globalRenderSemaphore.peakActive === 1);

// ------------------------------------------------------------------ AC3
console.log('\n== AC3：90 s 超时中止 + 杀进程 + 清理临时目录 ==');
const blockingStub = [
  '#!/bin/sh',
  '# PARSE-08 AC3 取证用阻塞桩：shell 内建 read 阻塞在 FIFO 上，不产生子进程。',
  'JOB=""',
  'for a in "$@"; do',
  '  case "$a" in',
  '    file://*/p) JOB=${a#file://}; JOB=${JOB%/p} ;;',
  '  esac',
  'done',
  'mkfifo "$JOB/block.fifo"',
  'read _ < "$JOB/block.fifo"',
  '',
].join('\n');
execFileSync(
  'docker',
  [
    'exec',
    '-i',
    container,
    'sh',
    '-c',
    'cat > /tmp/parse08-blocking-soffice && chmod +x /tmp/parse08-blocking-soffice',
  ],
  { input: blockingStub },
);

const blockingSample = pptxSamples[0];
if (blockingSample === undefined) throw new Error('manifest 里没有可用的 PPTX 样本');
const blockingBytes = new Uint8Array(readFileSync(join(FIXTURES, blockingSample.file)));
const blockingChannel = createLibreOfficeChannel({
  container,
  sofficePath: '/tmp/parse08-blocking-soffice',
  logger,
  lock: pgLock.lock,
});
const jobsBeforeTimeout = intervals.length;
const timeoutStartedAt = Date.now();
let timeoutError: { code?: string; message?: string } | undefined;
try {
  await blockingChannel.convert({ bytes: blockingBytes });
} catch (err) {
  timeoutError = err as { code?: string; message?: string };
}
const timeoutElapsed = Date.now() - timeoutStartedAt;
const timeoutJobs = intervals.slice(jobsBeforeTimeout);
const blockingJobId = timeoutJobs[0]?.jobId ?? 'unknown';

const probe = execFileSync(
  'docker',
  [
    'exec',
    container,
    'sh',
    '-c',
    [
      `if [ -e /work/${blockingJobId} ]; then echo dir=LEFTOVER; else echo dir=GONE; fi`,
      'n=0',
      'for d in /proc/[0-9]*; do',
      '  p=${d#/proc/}',
      '  if [ "$p" != "$$" ]; then',
      '    c=$(tr \'\\0\' \' \' < "$d/cmdline" 2>/dev/null || true)',
      `    case "$c" in *${blockingJobId}*|*parse08-blocking-soffice*) n=$((n+1)); echo "leftover: $p :: $c" ;; esac`,
      '  fi',
      'done',
      'echo "leftover_processes=$n"',
    ].join('\n'),
  ],
  { encoding: 'utf8' },
).trim();
console.log(
  `  超时耗时=${timeoutElapsed} ms  jobId=${blockingJobId}  错误码=${timeoutError?.code ?? 'none'}`,
);
console.log(`  容器内核验：${probe.replace(/\n/g, ' | ')}`);
check(
  '按 90 s 配置触发超时',
  timeoutError?.code === 'timeout' && timeoutElapsed >= 89_000 && timeoutElapsed < 130_000,
  `elapsedMs=${timeoutElapsed}`,
);
check('本次临时目录已清理', probe.includes('dir=GONE'));
check('无残留转换进程', probe.includes('leftover_processes=0'));

const afterTimeout = await renderDocument({
  courseId,
  docId: blockingSample.slug,
  kind: 'pptx',
  bytes: blockingBytes,
  pages: parsePptx(blockingBytes, { docId: blockingSample.slug }).pages,
  storage,
  channel,
  logger,
});
check('超时后正常任务仍可处理', afterTimeout.status === 'converted', `status=${afterTimeout.status}`);

// ------------------------------------------------------------------ AC4
console.log('\n== AC4：容器不可用时故障可诊断，原文仍可交给后续阶段 ==');
const brokenChannel = createLibreOfficeChannel({
  container: 'examgraph-libreoffice-does-not-exist',
  logger,
  lock: pgLock.lock,
});
const ac4CourseId = `${courseId}-ac4`;
const ac4Parsed = parsePptx(blockingBytes, { docId: blockingSample.slug });
const ac4 = await renderDocument({
  courseId: ac4CourseId,
  docId: blockingSample.slug,
  kind: 'pptx',
  bytes: blockingBytes,
  pages: ac4Parsed.pages,
  order: ac4Parsed.order,
  storage,
  channel: brokenChannel,
  logger,
});
console.log(
  `  status=${ac4.status} error=${JSON.stringify(ac4.error)} diagnostics=${JSON.stringify(ac4.diagnostics)} ` +
    `pages=${ac4.pages.length} pdfKey=${ac4.pdfKey}`,
);
check('状态为 failed 且没有可用 PDF', ac4.status === 'failed' && ac4.pdfKey === null);
check(
  '产出 render_failed 诊断与稳定原因码',
  ac4.diagnostics[0]?.code === 'render_failed' && ac4.error?.code === 'container_unavailable',
);
check(
  '原文页原样返回',
  ac4.pages === ac4Parsed.pages && ac4.pages.length > 0,
  `pages=${ac4.pages.length}`,
);
check(
  '对象存储没有该次渲染产物',
  !(await storage.exists(renderPdfKey(ac4CourseId, blockingSample.slug))),
);

// ------------------------------------------------------------------ 页位图
console.log('\n== 页位图按需生成与缓存 ==');
const bitmapSample = pptxSamples[pptxSamples.length - 1];
if (bitmapSample !== undefined) {
  const first = await ensurePageBitmap({
    courseId,
    docId: bitmapSample.slug,
    page: 1,
    storage,
    channel,
  });
  const second = await ensurePageBitmap({
    courseId,
    docId: bitmapSample.slug,
    page: 1,
    storage,
    channel,
  });
  console.log(
    `  key=${first.key} 首次 cached=${first.cached} bytes=${first.bytes.byteLength}；二次 cached=${second.cached}`,
  );
  check(
    '位图写入 {courseId}/page/{docId}/{n}.webp',
    first.key === `${courseId}/page/${bitmapSample.slug}/1.webp` &&
      first.cached === false &&
      first.bytes.byteLength > 0,
  );
  check('二次请求命中缓存', second.cached === true);
}

console.log(`\n转换任务总数=${convertJobs()}  信号量峰值=${globalRenderSemaphore.peakActive}`);
await pgLock.close();
console.log(allPass ? '全部通过' : '存在失败项');
process.exit(allPass ? 0 : 1);
