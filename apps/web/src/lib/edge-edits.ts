/**
 * WEB-11 边编辑纯函数：草稿合成、基线哈希、环路径格式化与证据页码整理。
 * 严格沿用 `@examgraph/schema` 的 `UserEdits` 与 `@examgraph/engine` 的有效图合成。
 */
import { buildEffectiveGraph, type EffectiveEdge } from '@examgraph/engine';
import type {
  CourseGraph,
  DependencyType,
  EdgeEdit,
  KnowledgeEdge,
  UserEdits,
  UserStudyState,
} from '@examgraph/schema';

export interface EdgeEditDraft {
  nextEdits: UserEdits;
  dryRunEdit: Partial<UserEdits>;
  /**
   * API-03 的 `mergeAddedEdges` 按 ID 合并不会删除缺省项；
   * 删除新增边时需将完整 `nextState` 交给 dry-run 并置空 `dryRunEdit`。
   */
  useFullStateForDryRun: boolean;
  summary: string;
}

export interface AddEdgeInput {
  id?: string;
  source: string;
  target: string;
  type: 'hard' | 'soft';
  why: string;
}

export interface AddEdgeDraft extends EdgeEditDraft {
  addedEdge: KnowledgeEdge;
}

export function cloneEdits(edits: UserEdits): UserEdits {
  return {
    edges: Object.fromEntries(
      Object.entries(edits.edges).map(([id, action]) => [id, { ...action }]),
    ),
    addedEdges: edits.addedEdges.map((edge) => ({
      ...edge,
      evidence: edge.evidence.map((ev) => ({ ...ev, blocks: [...ev.blocks] })),
    })),
    nodes: Object.fromEntries(
      Object.entries(edits.nodes).map(([id, value]) => [id, { ...value }]),
    ),
    forcedInclude: [...edits.forcedInclude],
    diagramOverride: { ...edits.diagramOverride },
  };
}

export function cloneStudyState(state: UserStudyState): UserStudyState {
  return {
    ...state,
    dailyBudget: state.dailyBudget.map((entry) => ({ ...entry })),
    nodeStates: Object.fromEntries(
      Object.entries(state.nodeStates).map(([id, value]) => [id, { ...value }]),
    ),
    done: [...state.done],
    edits: cloneEdits(state.edits),
    params: { ...state.params },
    progress: Object.fromEntries(
      Object.entries(state.progress).map(([id, value]) => [id, { ...value }]),
    ),
  };
}

export function resolveEffectiveEdges(
  graph: CourseGraph,
  edits: UserEdits,
  softMode: 'discount' | 'promote' = 'discount',
): EffectiveEdge[] {
  return [...buildEffectiveGraph(graph, edits, { softMode }).edges];
}

export function isAddedEdge(edits: UserEdits, edgeId: string): boolean {
  return edits.addedEdges.some((edge) => edge.id === edgeId);
}

export function nextToggleType(current: DependencyType): 'hard' | 'soft' {
  return current === 'hard' ? 'soft' : 'hard';
}

export function formatEdgeActionLabel(action: EdgeEdit): string {
  switch (action.action) {
    case 'confirm':
      return '确认先修边';
    case 'delete':
      return '删除边';
    case 'reverse':
      return '反向边方向';
    case 'setType':
      return action.type === 'hard' ? '切换为硬依赖' : action.type === 'soft' ? '切换为软依赖' : '切换为关联参考';
  }
}

export function formatEvidencePages(edge: Pick<KnowledgeEdge, 'evidence'>): string {
  const pages = [...new Set(edge.evidence.map((item) => item.page).filter((page) => Number.isFinite(page)))].sort(
    (a, b) => a - b,
  );
  if (pages.length === 0) return '无页码依据';
  return `第 ${pages.join('、')} 页`;
}

export function buildEdgeEditDraft(
  currentEdits: UserEdits,
  edge: Pick<KnowledgeEdge, 'id' | 'source' | 'target' | 'type'>,
  action: EdgeEdit,
): EdgeEditDraft {
  const nextEdits = cloneEdits(currentEdits);
  const label = formatEdgeActionLabel(action);

  if (isAddedEdge(nextEdits, edge.id)) {
    const idx = nextEdits.addedEdges.findIndex((item) => item.id === edge.id);
    const existing = nextEdits.addedEdges[idx]!;
    if (action.action === 'delete') {
      nextEdits.addedEdges.splice(idx, 1);
      return {
        nextEdits,
        dryRunEdit: {},
        useFullStateForDryRun: true,
        summary: `${label}（${existing.source} → ${existing.target}）`,
      };
    }
    const updated: KnowledgeEdge =
      action.action === 'reverse'
        ? { ...existing, source: existing.target, target: existing.source }
        : action.action === 'setType'
          ? { ...existing, type: action.type }
          : { ...existing, origin: 'user' };
    nextEdits.addedEdges[idx] = updated;
    return {
      nextEdits,
      dryRunEdit: { addedEdges: [updated] },
      useFullStateForDryRun: false,
      summary: `${label}（${existing.source} → ${existing.target}）`,
    };
  }

  // 原图边：遵循已裁决的 D4 局部口径，同一 edgeId 的最新操作覆盖既有操作
  nextEdits.edges[edge.id] = { ...action };
  return {
    nextEdits,
    dryRunEdit: { edges: { [edge.id]: { ...action } } },
    useFullStateForDryRun: false,
    summary: `${label}（${edge.source} → ${edge.target}）`,
  };
}

let addEdgeSeq = 0;

export function buildAddEdgeDraft(
  currentEdits: UserEdits,
  input: AddEdgeInput,
): AddEdgeDraft {
  addEdgeSeq += 1;
  const id = input.id ?? `ue_${Date.now().toString(36)}_${addEdgeSeq}`;
  const addedEdge: KnowledgeEdge = {
    id,
    source: input.source,
    target: input.target,
    type: input.type,
    confidence: 1,
    why: input.why.trim(),
    evidence: [],
    origin: 'user',
  };
  const nextEdits = cloneEdits(currentEdits);
  nextEdits.addedEdges.push(addedEdge);
  const typeLabel = input.type === 'hard' ? '硬依赖' : '软依赖';
  return {
    nextEdits,
    dryRunEdit: { addedEdges: [addedEdge] },
    useFullStateForDryRun: false,
    addedEdge,
    summary: `新增${typeLabel}（${input.source} → ${input.target}）`,
  };
}

/** 从 API-03 dry-run 400 错误中提取闭合环路径；非环错误返回 null。 */
export function extractCycleFromError(error: unknown): string[] | null {
  if (error === null || typeof error !== 'object') return null;
  const details = (error as { details?: unknown }).details;
  if (details === null || typeof details !== 'object') return null;
  const record = details as Record<string, unknown>;
  if (record['reason'] !== 'cycle' || !Array.isArray(record['cycle'])) return null;
  const cycle = record['cycle'].filter((item): item is string => typeof item === 'string' && item !== '');
  return cycle.length >= 2 ? cycle : null;
}

/** 格式化红色 Toast 文案：始终包含完整 ID 环路径（如 A→B→C→A）。 */
export function formatCycleToast(
  cycle: readonly string[],
  nodeTitle?: (id: string) => string,
): string {
  const idPath = cycle.join('→');
  if (nodeTitle === undefined) {
    return `无法应用编辑：检测到循环依赖 ${idPath}`;
  }
  const titlePath = cycle.map(nodeTitle).join('→');
  if (titlePath === idPath) {
    return `无法应用编辑：检测到循环依赖 ${idPath}`;
  }
  return `无法应用编辑：检测到循环依赖 ${idPath}（${titlePath}）`;
}

function fnv1a64(input: string): string {
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  let hash = 0xcbf29ce484222325n;
  for (let i = 0; i < input.length; i += 1) {
    hash = ((hash ^ BigInt(input.charCodeAt(i))) * prime) & mask;
  }
  return hash.toString(16).padStart(16, '0');
}

/** 规范化 UserEdits 的基线哈希，用于提交前乐观并发冲突检测。 */
export function stableEditsHash(edits: UserEdits): string {
  const sortedEdges = Object.keys(edits.edges)
    .sort((a, b) => a.localeCompare(b))
    .map((id) => [id, edits.edges[id]]);
  const sortedAdded = [...edits.addedEdges]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      type: edge.type,
      confidence: edge.confidence,
      why: edge.why,
      origin: edge.origin,
    }));
  const sortedNodes = Object.keys(edits.nodes)
    .sort((a, b) => a.localeCompare(b))
    .map((id) => [id, edits.nodes[id]]);
  const sortedForced = [...new Set(edits.forcedInclude)].sort((a, b) => a.localeCompare(b));
  const sortedOverride = Object.keys(edits.diagramOverride)
    .sort((a, b) => a.localeCompare(b))
    .map((id) => [id, edits.diagramOverride[id]]);

  return fnv1a64(
    JSON.stringify({
      edges: sortedEdges,
      addedEdges: sortedAdded,
      nodes: sortedNodes,
      forcedInclude: sortedForced,
      diagramOverride: sortedOverride,
    }),
  );
}
