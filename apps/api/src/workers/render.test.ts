/**
 * PARSE-08 —— 渲染 worker 守卫（docker exec 与对象存储全部注入，不依赖真容器）。
 *
 * 覆盖：全局单并发信号量（AC2）、90 s 超时 kill + 临时目录清理（AC3）、
 * 容器不可用时的可诊断失败与原文保留（AC4）、存储键与页位图缓存。
 */
import { describe, expect, it, vi } from 'vitest';

import type { SlideOrder } from '@examgraph/docparse';
import type { DocPage } from '@examgraph/schema';

import {
  createLibreOfficeChannel,
  createSemaphore,
  ensurePageBitmap,
  globalRenderSemaphore,
  renderDocument,
} from './render.js';
import type {
  DockerExec,
  DockerExecRequest,
  LibreOfficeChannelOptions,
  ObjectStorage,
  RenderLogger,
} from './render.js';
import { RenderLockAbortedError } from './render-lock.js';
import type { RenderLock } from './render-lock.js';

const CONTAINER = 'examgraph-libreoffice-test';
const PDF_B64 = Buffer.from('%PDF-1.7\nfake').toString('base64');
const PDF_BYTES = new Uint8Array(Buffer.from(PDF_B64, 'base64'));

const PDFINFO_OUT = ['Pages:           12', 'Page size:       960.009 x 540 pts'].join('\n');

interface FakeDocker {
  exec: DockerExec;
  calls: DockerExecRequest[];
  scripts: string[];
  jobDirs: string[];
  cleanupCount: () => number;
}

function scriptOf(request: DockerExecRequest): string {
  const index = request.args.indexOf('-c');
  return index >= 0 ? (request.args[index + 1] ?? '') : '';
}

function jobDirOf(request: DockerExecRequest): string {
  return request.args[request.args.length - 1] ?? '';
}

function isCleanup(script: string): boolean {
  return script.includes('rm -rf');
}

/** 假 docker：转换脚本按 handler 决定行为，其余脚本返回固定输出 */
function createFakeDocker(
  convert: (request: DockerExecRequest) => Promise<void> = async () => undefined,
): FakeDocker {
  const calls: DockerExecRequest[] = [];
  const scripts: string[] = [];
  const jobDirs: string[] = [];

  const exec: DockerExec = async (request) => {
    calls.push(request);
    const script = scriptOf(request);
    scripts.push(script);
    if (isCleanup(script)) {
      jobDirs.push(jobDirOf(request));
      return { stdout: '', stderr: '' };
    }
    if (script.includes('cat > "$JOB/in.pptx"')) {
      await convert(request);
      return { stdout: '', stderr: '' };
    }
    if (script.includes('pdfinfo')) return { stdout: PDFINFO_OUT, stderr: '' };
    if (script.includes('base64 "$JOB/out/in.pdf"')) return { stdout: PDF_B64, stderr: '' };
    if (script.includes('pdftoppm')) return { stdout: '', stderr: '' };
    if (script.includes('base64 "$JOB/page.webp"')) {
      return { stdout: Buffer.from('RIFFwebp').toString('base64'), stderr: '' };
    }
    throw new Error(`假 docker 未覆盖的脚本：${script}`);
  };

  return { exec, calls, scripts, jobDirs, cleanupCount: () => jobDirs.length };
}

function createMemoryStorage(): ObjectStorage & { objects: Map<string, Uint8Array> } {
  const objects = new Map<string, Uint8Array>();
  return {
    objects,
    async put(key, bytes) {
      objects.set(key, bytes);
    },
    async get(key) {
      const found = objects.get(key);
      if (found === undefined) throw new Error(`对象不存在：${key}`);
      return found;
    },
    async exists(key) {
      return objects.has(key);
    },
  };
}

function createLogger(): RenderLogger & { warns: unknown[][]; infos: unknown[][] } {
  const warns: unknown[][] = [];
  const infos: unknown[][] = [];
  return {
    warns,
    infos,
    info(payload, message) {
      infos.push([payload, message]);
    },
    warn(payload, message) {
      warns.push([payload, message]);
    },
  };
}

/** 默认锁：除跨进程用例外，进程内信号量已足够 */
const testLock: RenderLock = {
  async acquire() {
    return {
      async release() {
        /* noop */
      },
    };
  },
};

interface LockRegistry {
  holders: number;
  peak: number;
}

/** 假跨进程锁：多个 channel 实例共享同一 registry 时即模拟多个 worker 进程 */
function createSharedLock(registry: LockRegistry): RenderLock {
  return {
    async acquire(options = {}) {
      while (registry.holders > 0) {
        if (options.signal?.aborted === true) throw new RenderLockAbortedError();
        await new Promise((resolve) => setTimeout(resolve, 1));
      }
      registry.holders += 1;
      registry.peak = Math.max(registry.peak, registry.holders);
      let released = false;
      return {
        async release() {
          if (released) return;
          released = true;
          registry.holders -= 1;
        },
      };
    },
  };
}

const PAGES: DocPage[] = [
  {
    docId: 'doc-1',
    page: 1,
    kind: 'pptx',
    width: 960,
    height: 540,
    hasTextLayer: true,
    blocks: [],
  },
];

/** 12 页可见幻灯片（16:9，960×540 pt），与假 pdfinfo 的页数、页尺寸一致 */
const ORDER: SlideOrder = {
  slideWidthEmu: 12_192_000,
  slideHeightEmu: 6_858_000,
  aspectRatio: 12_192_000 / 6_858_000,
  slides: Array.from({ length: 12 }, (_, i) => ({
    path: `ppt/slides/slide${i + 1}.xml`,
    relId: `rId${i + 2}`,
    slideId: String(256 + i),
    position: i + 1,
  })),
  hiddenSlides: [],
  totalSlides: 12,
  declaredSlideCount: 12,
  slideCountMismatch: false,
};

/** 调用方已解析出的页序：worker 不重复解包，字节只透传给通道 */
const PPTX_BYTES = new Uint8Array([1, 2, 3]);

describe('PARSE-08 单并发信号量（AC2）', () => {
  it('并发 5 个任务时峰值并发恒为 1', async () => {
    const semaphore = createSemaphore(1);
    let running = 0;
    let peak = 0;

    await Promise.all(
      Array.from({ length: 5 }, () =>
        semaphore.run(async () => {
          running += 1;
          peak = Math.max(peak, running);
          await new Promise((resolve) => setTimeout(resolve, 5));
          running -= 1;
        }),
      ),
    );

    expect(peak).toBe(1);
    expect(semaphore.peakActive).toBe(1);
    expect(semaphore.active).toBe(0);
  });

  it('全局信号量限流为 1', () => {
    expect(globalRenderSemaphore.maxConcurrency).toBe(1);
  });

  it('通道的 5 个并发转换在容器侧串行执行', async () => {
    const fake = createFakeDocker();
    let running = 0;
    let peak = 0;
    const inner = fake.exec;
    const serialExec: DockerExec = async (request) => {
      if (scriptOf(request).includes('cat > "$JOB/in.pptx"')) {
        running += 1;
        peak = Math.max(peak, running);
        await new Promise((resolve) => setTimeout(resolve, 5));
        running -= 1;
      }
      return inner(request);
    };

    const channel = createLibreOfficeChannel({ container: CONTAINER, exec: serialExec, lock: testLock });
    await Promise.all(
      Array.from({ length: 5 }, () => channel.convert({ bytes: new Uint8Array([1, 2, 3]) })),
    );

    expect(peak).toBe(1);
  });
});

describe('PARSE-08 LibreOffice 通道', () => {
  it('成功转换：显式禁用隐藏页导出，读回页数与页尺寸，并在结束后清理临时目录', async () => {
    const fake = createFakeDocker();
    const channel = createLibreOfficeChannel({ container: CONTAINER, exec: fake.exec, lock: testLock });

    const output = await channel.convert({ bytes: new Uint8Array([1, 2, 3]), fileName: 'doc-1.pptx' });

    expect(output.pageCount).toBe(12);
    expect(output.pageSize).toEqual({ width: 960.009, height: 540 });
    expect(Buffer.from(output.pdf).toString('base64')).toBe(PDF_B64);

    const convertCall = fake.calls.find((c) => scriptOf(c).includes('cat > "$JOB/in.pptx"'));
    expect(convertCall?.args).toContain(CONTAINER);
    expect(convertCall?.args).toContain('-i');
    expect(convertCall?.input).toEqual(new Uint8Array([1, 2, 3]));
    expect(convertCall?.args.some((arg) => arg.includes('ExportHiddenSlides'))).toBe(true);
    expect(fake.cleanupCount()).toBe(1);
  });

  it('超时：中止转换、杀残留进程并清理临时目录，随后正常任务仍可处理（AC3）', async () => {
    const blocked: DockerExecRequest[] = [];
    const fake = createFakeDocker(
      (request) =>
        new Promise<void>((_resolve, reject) => {
          blocked.push(request);
          request.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    const channel = createLibreOfficeChannel({ container: CONTAINER, exec: fake.exec, lock: testLock });

    await expect(
      channel.convert({ bytes: new Uint8Array([1]), timeoutMs: 50 }),
    ).rejects.toMatchObject({ name: 'RenderChannelError', code: 'timeout' });

    expect(blocked).toHaveLength(1);
    expect(blocked[0]?.signal?.aborted).toBe(true);
    expect(fake.cleanupCount()).toBe(1);
    expect(fake.scripts.some((s) => s.includes('kill -9'))).toBe(true);

    const working = createFakeDocker();
    const nextChannel = createLibreOfficeChannel({ container: CONTAINER, exec: working.exec, lock: testLock });
    const output = await nextChannel.convert({ bytes: new Uint8Array([1]) });
    expect(output.pageCount).toBe(12);
  });

  it('容器不可用：稳定的原因码，且仍执行清理（AC4）', async () => {
    const calls: DockerExecRequest[] = [];
    const exec: DockerExec = async (request) => {
      calls.push(request);
      if (isCleanup(scriptOf(request))) return { stdout: '', stderr: '' };
      throw new Error('Cannot connect to the Docker daemon at unix:///var/run/docker.sock');
    };
    const channel = createLibreOfficeChannel({ container: CONTAINER, exec, lock: testLock });

    await expect(channel.convert({ bytes: new Uint8Array([1]) })).rejects.toMatchObject({
      name: 'RenderChannelError',
      code: 'container_unavailable',
    });
    expect(calls.some((c) => isCleanup(scriptOf(c)))).toBe(true);
  });

  it('soffice 非零退出：conversion_failed，并带上容器日志尾部', async () => {
    const exec: DockerExec = async (request) => {
      const script = scriptOf(request);
      if (isCleanup(script)) return { stdout: '', stderr: '' };
      if (script.includes('cat > "$JOB/in.pptx"')) {
        throw new Error('docker exec 失败（退出码 1）：Error: source file could not be loaded');
      }
      return { stdout: '', stderr: '' };
    };
    const channel = createLibreOfficeChannel({ container: CONTAINER, exec, lock: testLock });

    await expect(channel.convert({ bytes: new Uint8Array([1]) })).rejects.toMatchObject({
      code: 'conversion_failed',
      message: expect.stringContaining('source file could not be loaded'),
    });
  });

  it('页位图：pdftoppm 单页 + cwebp，读回 webp 字节', async () => {
    const fake = createFakeDocker();
    const channel = createLibreOfficeChannel({ container: CONTAINER, exec: fake.exec, lock: testLock });

    const bitmap = await channel.renderPageBitmap({ pdf: PDF_BYTES, page: 3, dpi: 144 });

    expect(Buffer.from(bitmap).toString('utf8')).toBe('RIFFwebp');
    const renderCall = fake.calls.find((c) => scriptOf(c).includes('pdftoppm'));
    expect(scriptOf(renderCall as DockerExecRequest)).toContain('cwebp');
    expect(renderCall?.args).toContain('3');
    expect(renderCall?.args).toContain('144');
    expect(fake.cleanupCount()).toBe(1);
  });
});

describe('PARSE-08 文档级渲染与存储', () => {
  it('PPTX 成功：PDF 存 {courseId}/render/{docId}.pdf，失配与映射随结果返回', async () => {
    const fake = createFakeDocker();
    const channel = createLibreOfficeChannel({ container: CONTAINER, exec: fake.exec, lock: testLock });
    const storage = createMemoryStorage();
    const logger = createLogger();

    const result = await renderDocument({
      courseId: 'course-1',
      docId: 'doc-1',
      kind: 'pptx',
      bytes: PPTX_BYTES,
      order: ORDER,
      pages: PAGES,
      storage,
      channel,
      logger,
    });

    expect(result.status).toBe('converted');
    expect(result.pdfKey).toBe('course-1/render/doc-1.pdf');
    expect(storage.objects.has('course-1/render/doc-1.pdf')).toBe(true);
    expect(result.pageMap).toBeDefined();
    expect(result.pages).toBe(PAGES);
    expect(result.error).toBeUndefined();
  });

  it('原生 PDF 旁路：不调用通道、不写渲染产物', async () => {
    const convert = vi.fn();
    const storage = createMemoryStorage();

    const result = await renderDocument({
      courseId: 'course-1',
      docId: 'doc-2',
      kind: 'pdf',
      bytes: PDF_BYTES,
      pages: PAGES,
      storage,
      channel: { convert },
    });

    expect(result.status).toBe('native_pdf');
    expect(result.pdfKey).toBeNull();
    expect(convert).not.toHaveBeenCalled();
    expect(storage.objects.size).toBe(0);
  });

  it('容器不可用：告警 + 无 PDF + 原文原样返回（AC4）', async () => {
    const exec: DockerExec = async (request) => {
      if (isCleanup(scriptOf(request))) return { stdout: '', stderr: '' };
      throw new Error('Cannot connect to the Docker daemon');
    };
    const channel = createLibreOfficeChannel({ container: CONTAINER, exec, lock: testLock });
    const storage = createMemoryStorage();
    const logger = createLogger();

    const result = await renderDocument({
      courseId: 'course-1',
      docId: 'doc-1',
      kind: 'pptx',
      bytes: PPTX_BYTES,
      order: ORDER,
      pages: PAGES,
      storage,
      channel,
      logger,
    });

    expect(result.status).toBe('failed');
    expect(result.pdfKey).toBeNull();
    expect(result.error?.code).toBe('container_unavailable');
    expect(result.diagnostics).toEqual([
      { code: 'render_failed', message: expect.stringContaining('Docker daemon') },
    ]);
    expect(result.pages).toBe(PAGES);
    expect(storage.objects.size).toBe(0);
    expect(logger.warns).toHaveLength(1);
  });
});

describe('PARSE-08 页位图按需生成与缓存', () => {
  it('未命中时渲染并缓存到 {courseId}/page/{docId}/{n}.webp，命中后不再渲染', async () => {
    const fake = createFakeDocker();
    const channel = createLibreOfficeChannel({ container: CONTAINER, exec: fake.exec, lock: testLock });
    const storage = createMemoryStorage();
    await storage.put('course-1/render/doc-1.pdf', PDF_BYTES, 'application/pdf');

    const first = await ensurePageBitmap({
      courseId: 'course-1',
      docId: 'doc-1',
      page: 3,
      storage,
      channel,
    });

    expect(first.key).toBe('course-1/page/doc-1/3.webp');
    expect(first.cached).toBe(false);
    expect(storage.objects.has('course-1/page/doc-1/3.webp')).toBe(true);

    const renderCalls = fake.calls.filter((c) => scriptOf(c).includes('pdftoppm')).length;
    const second = await ensurePageBitmap({
      courseId: 'course-1',
      docId: 'doc-1',
      page: 3,
      storage,
      channel,
    });

    expect(second.cached).toBe(true);
    expect(fake.calls.filter((c) => scriptOf(c).includes('pdftoppm')).length).toBe(renderCalls);
  });
});

describe('PARSE-08 跨进程单并发（AC2）', () => {
  it('缺少跨进程锁时拒绝创建通道', () => {
    const withoutLock = {
      container: CONTAINER,
      exec: createFakeDocker().exec,
    } as unknown as LibreOfficeChannelOptions;

    expect(() => createLibreOfficeChannel(withoutLock)).toThrow(TypeError);
  });

  it('两个进程（各自信号量）共享跨进程锁时，容器侧峰值并发为 1', async () => {
    const registry: LockRegistry = { holders: 0, peak: 0 };
    const shared = createSharedLock(registry);
    const base = createFakeDocker();
    let running = 0;
    let peak = 0;
    const countingExec: DockerExec = async (request) => {
      if (scriptOf(request).includes('cat > "$JOB/in.pptx"')) {
        running += 1;
        peak = Math.max(peak, running);
        await new Promise((resolve) => setTimeout(resolve, 5));
        running -= 1;
      }
      return base.exec(request);
    };

    const processA = createLibreOfficeChannel({
      container: CONTAINER,
      exec: countingExec,
      semaphore: createSemaphore(1),
      lock: shared,
    });
    const processB = createLibreOfficeChannel({
      container: CONTAINER,
      exec: countingExec,
      semaphore: createSemaphore(1),
      lock: shared,
    });

    await Promise.all([
      ...Array.from({ length: 3 }, () => processA.convert({ bytes: new Uint8Array([1]) })),
      ...Array.from({ length: 3 }, () => processB.convert({ bytes: new Uint8Array([1]) })),
    ]);

    expect(peak).toBe(1);
    expect(registry.peak).toBe(1);
    expect(registry.holders).toBe(0);
  });

  it('锁覆盖清理：清理脚本执行时锁仍被持有，结束后归还', async () => {
    const registry: LockRegistry = { holders: 0, peak: 0 };
    const base = createFakeDocker();
    let holdersDuringCleanup = -1;
    const exec: DockerExec = async (request) => {
      if (isCleanup(scriptOf(request))) holdersDuringCleanup = registry.holders;
      return base.exec(request);
    };

    const channel = createLibreOfficeChannel({
      container: CONTAINER,
      exec,
      lock: createSharedLock(registry),
    });
    await channel.convert({ bytes: new Uint8Array([1]) });

    expect(holdersDuringCleanup).toBe(1);
    expect(registry.holders).toBe(0);
  });

  it('等待锁时被取消：conversion_failed，且不触碰容器', async () => {
    // 锁被别的进程占着（holders=1），本进程只能等
    const registry: LockRegistry = { holders: 1, peak: 1 };
    const fake = createFakeDocker();
    const channel = createLibreOfficeChannel({
      container: CONTAINER,
      exec: fake.exec,
      lock: createSharedLock(registry),
    });

    const controller = new AbortController();
    const pending = channel.convert({ bytes: new Uint8Array([1]), signal: controller.signal });
    controller.abort();

    await expect(pending).rejects.toMatchObject({ code: 'conversion_failed' });
    expect(fake.calls).toHaveLength(0);
    expect(registry.holders).toBe(1);
  });

  it('锁释放失败只告警，不影响转换结果', async () => {
    const logger = createLogger();
    const base = createFakeDocker();
    const failingLock: RenderLock = {
      async acquire() {
        return {
          async release() {
            throw new Error('unlock failed');
          },
        };
      },
    };

    const channel = createLibreOfficeChannel({
      container: CONTAINER,
      exec: base.exec,
      lock: failingLock,
      logger,
    });
    const output = await channel.convert({ bytes: new Uint8Array([1]) });

    expect(output.pageCount).toBe(12);
    expect(
      logger.warns.some(
        ([payload]) => (payload as { event?: string }).event === 'libreoffice_lock_release_failed',
      ),
    ).toBe(true);
  });
});
