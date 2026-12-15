/**
 * AGENT-07 S12 —— 逐任务结算（§5.4、§7.2、D7 局部裁决）。
 *
 * 时点（D7 局部裁决）：图谱在 S7 结束时发布；S12 在所有生成阶段（含后续 S8–S11 资产）完成
 * 后运行，是唯一写最终 done 的结算阶段。S12 负责：
 * 1. 按实际 usage 账本对账：重试产生的额外调用逐条计入；缓存命中（`cacheHit=true`）不计入
 *    Token/字符数合计（只统计命中次数）。Token 合计 = 所有非缓存行 promptTokens+completionTokens，
 *    字符数 = 所有非缓存行 characters，均要求非负安全整数。
 * 2. 清理本任务临时对象：只列出并删除 `tmp/jobs/<jobId>/` 前缀下的对象，正式产物（如
 *    `courses/...`）与其他任务前缀的对象保持不动；重复调用幂等。
 * 3. 清理完成后发出 done 事件（含课程 id、stats 与 cost{tokens,chars}），返回完整结算明细。
 */
export const S12_TEMP_PREFIX_ROOT = 'tmp/jobs/';

export interface SettlementObjectStore {
  /** 返回给定前缀下的对象 key 列表（实现可只返回命中前缀的 key）。 */
  listKeys(prefix: string): Promise<readonly string[]>;
  deleteKeys(keys: readonly string[]): Promise<void>;
}

export interface S12LedgerEntry {
  /** 阶段标识（如 S3、S6、S8、S9、S10、S11）。 */
  stage: string;
  /** 实际发生的 prompt token 数，缺省 0。 */
  promptTokens?: number;
  /** 实际发生的 completion token 数，缺省 0。 */
  completionTokens?: number;
  /** TTS/图表等字符数，缺省 0。 */
  characters?: number;
  /** 重试产生的额外调用；逐条计入实际用量。 */
  retry?: boolean;
  /** 缓存命中：不计入 Token/字符合计，仅记录命中次数。 */
  cacheHit?: boolean;
}

export interface S12StageUsage {
  promptTokens: number;
  completionTokens: number;
  tokens: number;
  characters: number;
  entries: number;
  retries: number;
  cacheHits: number;
}

export interface S12UsageSummary {
  tokens: { prompt: number; completion: number; total: number };
  characters: number;
  entries: number;
  retries: number;
  cacheHits: number;
  byStage: Record<string, S12StageUsage>;
}

export interface S12CleanupResult {
  prefix: string;
  deletedKeys: string[];
  deletedCount: number;
  remainingKeys: string[];
}

export interface S12DoneEvent {
  type: 'done';
  payload: {
    courseId: string;
    stats: Record<string, unknown>;
    cost: { tokens: number; chars: number };
  };
}

export interface S12SettleInput {
  courseId: string;
  jobId: string;
  ledger: readonly S12LedgerEntry[];
  objects?: SettlementObjectStore;
  stats?: Record<string, unknown>;
  settledAt?: string;
  emitEvent?: (event: S12DoneEvent) => void | Promise<void>;
}

export interface S12SettleResult {
  stage: 'S12';
  final: true;
  settledAt?: string;
  usage: S12UsageSummary;
  cleanup: S12CleanupResult;
  doneEvent: S12DoneEvent;
  warnings: string[];
}

const SAFE_JOB_ID = /^[A-Za-z0-9._-]+$/;

/** 本任务临时对象前缀；拒绝空值、路径分隔符与 `..`，避免误删其他前缀。 */
export function tempObjectPrefix(jobId: string): string {
  const trimmed = jobId.trim();
  if (trimmed === '' || trimmed === '.' || trimmed === '..' || !SAFE_JOB_ID.test(trimmed)) {
    throw new RangeError(`S12: 非法任务标识 ${JSON.stringify(jobId)}`);
  }
  return `${S12_TEMP_PREFIX_ROOT}${trimmed}/`;
}

function readCount(stage: string, field: string, value: number | undefined): number {
  if (value === undefined) return 0;
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`S12: 用量必须是非负安全整数（${stage}.${field}=${String(value)}）`);
  }
  return value;
}

interface MutableStageUsage {
  promptTokens: number;
  completionTokens: number;
  characters: number;
  entries: number;
  retries: number;
  cacheHits: number;
}

function emptyStageUsage(): MutableStageUsage {
  return {
    promptTokens: 0,
    completionTokens: 0,
    characters: 0,
    entries: 0,
    retries: 0,
    cacheHits: 0,
  };
}

function summarizeUsage(ledger: readonly S12LedgerEntry[]): S12UsageSummary {
  const byStage = new Map<string, MutableStageUsage>();
  const stageUsage = (stage: string): MutableStageUsage => {
    let entry = byStage.get(stage);
    if (entry === undefined) {
      entry = emptyStageUsage();
      byStage.set(stage, entry);
    }
    return entry;
  };
  let prompt = 0;
  let completion = 0;
  let characters = 0;
  let entries = 0;
  let retries = 0;
  let cacheHits = 0;
  for (const [index, row] of ledger.entries()) {
    const stage = typeof row.stage === 'string' ? row.stage.trim() : '';
    if (stage === '') {
      throw new RangeError(`S12: 账本第 ${index + 1} 行缺少 stage`);
    }
    const promptTokens = readCount(stage, 'promptTokens', row.promptTokens);
    const completionTokens = readCount(stage, 'completionTokens', row.completionTokens);
    const rowCharacters = readCount(stage, 'characters', row.characters);
    const usage = stageUsage(stage);
    if (row.cacheHit === true) {
      cacheHits += 1;
      usage.cacheHits += 1;
      continue;
    }
    prompt += promptTokens;
    completion += completionTokens;
    characters += rowCharacters;
    entries += 1;
    usage.promptTokens += promptTokens;
    usage.completionTokens += completionTokens;
    usage.characters += rowCharacters;
    usage.entries += 1;
    if (row.retry === true) {
      retries += 1;
      usage.retries += 1;
    }
  }
  const byStageRecord: Record<string, S12StageUsage> = {};
  for (const stage of [...byStage.keys()].sort()) {
    const usage = byStage.get(stage) as MutableStageUsage;
    byStageRecord[stage] = {
      promptTokens: usage.promptTokens,
      completionTokens: usage.completionTokens,
      tokens: usage.promptTokens + usage.completionTokens,
      characters: usage.characters,
      entries: usage.entries,
      retries: usage.retries,
      cacheHits: usage.cacheHits,
    };
  }
  return {
    tokens: { prompt, completion, total: prompt + completion },
    characters,
    entries,
    retries,
    cacheHits,
    byStage: byStageRecord,
  };
}

/**
 * 任务级结算：对账 → 清理本任务临时对象 → 生成并发出 done 事件。
 * 清理失败时直接抛错且不发送 done，避免“已完成”假象；重复调用幂等。
 */
export async function settleJobS12(input: S12SettleInput): Promise<S12SettleResult> {
  const prefix = tempObjectPrefix(input.jobId);
  const warnings: string[] = [];
  const usage = summarizeUsage(input.ledger);

  let deletedKeys: string[] = [];
  let remainingKeys: string[] = [];
  if (input.objects !== undefined) {
    const listed = await input.objects.listKeys(prefix);
    const targets = [...new Set(listed)].filter((key) => key.startsWith(prefix)).sort();
    if (targets.length > 0) await input.objects.deleteKeys(targets);
    deletedKeys = targets;
    const after = await input.objects.listKeys(prefix);
    remainingKeys = [...new Set(after)].filter((key) => key.startsWith(prefix)).sort();
    if (remainingKeys.length > 0) {
      warnings.push(`S12: 仍有 ${remainingKeys.length} 个本任务临时对象未清理`);
    }
  }

  const doneEvent: S12DoneEvent = {
    type: 'done',
    payload: {
      courseId: input.courseId,
      stats: { ...(input.stats ?? {}) },
      cost: { tokens: usage.tokens.total, chars: usage.characters },
    },
  };
  if (input.emitEvent !== undefined) await input.emitEvent(doneEvent);

  return {
    stage: 'S12',
    final: true,
    ...(input.settledAt === undefined ? {} : { settledAt: input.settledAt }),
    usage,
    cleanup: {
      prefix,
      deletedKeys,
      deletedCount: deletedKeys.length,
      remainingKeys,
    },
    doneEvent,
    warnings,
  };
}
