/**
 * PARSE-05 / PARSE-10 共用的 vision 调用超时封装。
 *
 * 只用 Web 标准（setTimeout + AbortController），docparse 不得依赖 node:*（ADR-3）。
 * 超时既 abort 传入的 signal，也直接 reject —— 适配器忽略 signal 时调用方仍能按时降级，
 * 不会把「永不返回的 provider」变成挂死的解析任务。
 */
export const DEFAULT_VISION_TIMEOUT_MS = 20_000;

export class VisionTimeoutError extends Error {
  readonly timeoutMs: number;

  constructor(timeoutMs: number) {
    super(`vision 调用超过 ${timeoutMs} ms 未返回`);
    this.name = 'VisionTimeoutError';
    this.timeoutMs = timeoutMs;
  }
}

/**
 * 在 timeoutMs 内运行 run；超时抛 VisionTimeoutError 并 abort signal。
 * run 自身抛错时原样向上抛，由调用方按失败降级。
 */
export async function withVisionTimeout<T>(
  run: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number = DEFAULT_VISION_TIMEOUT_MS,
): Promise<T> {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new RangeError('timeoutMs 必须是正的有限数');
  }

  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new VisionTimeoutError(timeoutMs));
    }, timeoutMs);
  });

  try {
    return await Promise.race([run(controller.signal), timeout]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
