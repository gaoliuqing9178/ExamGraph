/**
 * WEB-03 导入进度事件归约（纯函数）。
 *
 * 事件形态见 examgraph.md §7.2；刷新/重放时同一事件可能再次到达，
 * 所有字段按「覆盖/去重/取最新」语义处理，保证幂等（不重复累加）。
 */
export const PIPELINE_STAGES = [
  { id: 'S1', label: '课件解析' },
  { id: 'S2', label: '章节切分与骨架' },
  { id: 'S3', label: '知识点抽取' },
  { id: 'S4', label: '先修依赖推理' },
  { id: 'S5', label: '确定性校验与剪环' },
  { id: 'S6', label: '多信号对齐' },
  { id: 'S7', label: '权重融合与估时' },
  { id: 'S8', label: '讲义生成' },
  { id: 'S9', label: '题库生成与校验' },
  { id: 'S10', label: '口播稿与 TTS' },
  { id: 'S11', label: '难懂判定与图表' },
  { id: 'S12', label: '产出汇总与结算' },
] as const;

export type PipelineStageId = (typeof PIPELINE_STAGES)[number]['id'];
export type StageState = 'pending' | 'running' | 'completed' | 'failed';

/** 与 API-01 默认月额度一致（D7 裁决：待后续有额度接口再替换）。 */
export const MONTHLY_TOKEN_QUOTA = 5_000_000;
export const MONTHLY_CHAR_QUOTA = 200_000;

export interface PreviewNode {
  id: string;
  title: string;
  chapterId: string;
}

export interface AssetStatus {
  kind: string;
  nodeId: string;
  status: 'ready' | 'failed';
  url?: string;
  reason?: string;
  degraded?: boolean;
}

export interface WarningItem {
  code: string;
  message: string;
}

export interface ImportProgressState {
  currentStage: string | null;
  stageStates: Record<string, StageState>;
  stageProgress: number;
  stageMessage: string;
  nodes: Record<string, PreviewNode>;
  aligned: boolean;
  tokens: number;
  chars: number;
  assets: Record<string, AssetStatus>;
  warnings: WarningItem[];
  graphReady: boolean;
  graphReadyAt: string | null;
  done: boolean;
  failed: boolean;
  courseId: string | null;
}

const STAGE_INDEX = new Map<string, number>(PIPELINE_STAGES.map((stage, index) => [stage.id, index]));

export function createImportProgressState(): ImportProgressState {
  const stageStates: Record<string, StageState> = {};
  for (const stage of PIPELINE_STAGES) stageStates[stage.id] = 'pending';
  return {
    currentStage: null,
    stageStates,
    stageProgress: 0,
    stageMessage: '',
    nodes: {},
    aligned: false,
    tokens: 0,
    chars: 0,
    assets: {},
    warnings: [],
    graphReady: false,
    graphReadyAt: null,
    done: false,
    failed: false,
    courseId: null,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function parsePayload(raw: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function markStagesBefore(stageStates: Record<string, StageState>, index: number): void {
  for (let i = 0; i < index; i += 1) {
    const id = PIPELINE_STAGES[i]?.id;
    if (id !== undefined && stageStates[id] !== 'failed') stageStates[id] = 'completed';
  }
}

function applyStage(state: ImportProgressState, payload: Record<string, unknown>): ImportProgressState {
  const stage = asString(payload['stage']) ?? state.currentStage;
  const stageStates: Record<string, StageState> = { ...state.stageStates };
  let failed = state.failed;
  let stageProgress = state.stageProgress;
  let stageMessage = state.stageMessage;
  const status = asString(payload['status']);
  if (stage !== null) {
    const index = STAGE_INDEX.get(stage) ?? -1;
    if (index >= 0) markStagesBefore(stageStates, index);
    if (status === 'failed' || status === 'error') {
      stageStates[stage] = 'failed';
      failed = true;
    } else if (status === 'done' || status === 'completed' || status === 'success') {
      stageStates[stage] = 'completed';
    } else {
      stageStates[stage] = 'running';
    }
  }
  const progress = asNumber(payload['progress']);
  if (progress !== undefined) stageProgress = Math.min(1, Math.max(0, progress));
  const message = asString(payload['message']);
  if (message !== undefined) stageMessage = message;
  return { ...state, currentStage: stage, stageStates, failed, stageProgress, stageMessage };
}

function applyNodeAdded(state: ImportProgressState, payload: Record<string, unknown>): ImportProgressState {
  const node = payload['node'];
  if (!isRecord(node)) return state;
  const id = asString(node['id']);
  if (id === undefined) return state;
  const title = asString(node['title']) ?? id;
  const chapterId = asString(node['chapterId']) ?? '';
  const nodes: Record<string, PreviewNode> = {
    ...state.nodes,
    [id]: { id, title, chapterId },
  };
  return { ...state, nodes };
}

function applyCheckpoint(state: ImportProgressState, payload: Record<string, unknown>): ImportProgressState {
  const stage = asString(payload['stage']);
  const stageStates: Record<string, StageState> = { ...state.stageStates };
  let currentStage = state.currentStage;
  let stageProgress = state.stageProgress;
  if (stage !== undefined) {
    currentStage = stage;
    const index = STAGE_INDEX.get(stage) ?? -1;
    if (index >= 0) {
      markStagesBefore(stageStates, index);
      stageStates[stage] = 'completed';
      stageProgress = Math.max(stageProgress, (index + 1) / PIPELINE_STAGES.length);
    }
  }
  let tokens = state.tokens;
  let chars = state.chars;
  let graphReady = state.graphReady;
  let graphReadyAt = state.graphReadyAt;
  const outputObj = isRecord(payload['payload']) ? payload['payload'] : undefined;
  const readyAt =
    asString(payload['graphReadyAt']) ??
    asString(outputObj?.['graphReadyAt']) ??
    (outputObj !== undefined && isRecord(outputObj['output']) ? asString(outputObj['output']['graphReadyAt']) : undefined);
  if (stage === 'S7' || readyAt !== undefined) {
    graphReady = true;
    if (readyAt !== undefined) graphReadyAt = readyAt;
  }
  const usage = payload['usage'];
  if (isRecord(usage)) {
    const prompt = asNumber(usage['prompt']);
    const completion = asNumber(usage['completion']);
    if (prompt !== undefined || completion !== undefined) {
      tokens = (prompt ?? 0) + (completion ?? 0);
    }
    const usageChars = asNumber(usage['chars']);
    if (usageChars !== undefined) chars = usageChars;
  }
  return { ...state, currentStage, stageStates, stageProgress, tokens, chars, graphReady, graphReadyAt };
}

function applyAsset(state: ImportProgressState, payload: Record<string, unknown>, status: 'ready' | 'failed'): ImportProgressState {
  const kind = asString(payload['kind']);
  const nodeId = asString(payload['nodeId']);
  if (kind === undefined || nodeId === undefined) return state;
  const asset: AssetStatus = { kind, nodeId, status };
  const url = asString(payload['url']);
  if (url !== undefined) asset.url = url;
  const reason = asString(payload['reason']);
  if (reason !== undefined) asset.reason = reason;
  if (typeof payload['degraded'] === 'boolean') asset.degraded = payload['degraded'];
  return { ...state, assets: { ...state.assets, [`${kind}:${nodeId}`]: asset } };
}

function applyDone(state: ImportProgressState, payload: Record<string, unknown>): ImportProgressState {
  const stageStates: Record<string, StageState> = {};
  for (const stage of PIPELINE_STAGES) stageStates[stage.id] = 'completed';
  let tokens = state.tokens;
  let chars = state.chars;
  const cost = payload['cost'];
  if (isRecord(cost)) {
    const costTokens = asNumber(cost['tokens']);
    if (costTokens !== undefined) tokens = costTokens;
    const costChars = asNumber(cost['chars']);
    if (costChars !== undefined) chars = costChars;
  }
  return {
    ...state,
    currentStage: 'S12',
    stageStates,
    stageProgress: 1,
    done: true,
    graphReady: true,
    failed: false,
    tokens,
    chars,
    courseId: asString(payload['courseId']) ?? state.courseId,
  };
}

export function applyImportEvent(
  state: ImportProgressState,
  eventName: string,
  rawData: string,
): ImportProgressState {
  const payload = parsePayload(rawData);
  if (payload === null) return state;
  switch (eventName) {
    case 'stage':
      return applyStage(state, payload);
    case 'node_added':
      return applyNodeAdded(state, payload);
    case 'checkpoint':
      return applyCheckpoint(state, payload);
    case 'asset_ready':
      return applyAsset(state, payload, 'ready');
    case 'asset_failed':
      return applyAsset(state, payload, 'failed');
    case 'warning': {
      const code = asString(payload['code']) ?? 'WARNING';
      const message = asString(payload['message']) ?? '';
      const exists = state.warnings.some((item) => item.code === code && item.message === message);
      if (exists) return state;
      return { ...state, warnings: [...state.warnings, { code, message }] };
    }
    case 'done':
      return applyDone(state, payload);
    default:
      return state;
  }
}

export function alignWithGraphNodes(
  state: ImportProgressState,
  graphNodes: readonly { id: string; title: string; chapterId: string }[],
): ImportProgressState {
  const nodes: Record<string, PreviewNode> = {};
  for (const node of graphNodes) {
    nodes[node.id] = { id: node.id, title: node.title, chapterId: node.chapterId };
  }
  return { ...state, nodes, aligned: true };
}

export function usagePercent(value: number, quota: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(quota) || quota <= 0) return 0;
  return (value / quota) * 100;
}
