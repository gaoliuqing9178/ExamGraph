/**
 * WEB-07 学习页纯函数：五视图可见性、模式映射、初始视图决策优先级、大纲与计时格式化。
 * 严格沿用 `@examgraph/schema` 的 `LearnMode` / `LearnView` / `NodeProgress`（D4 裁决）。
 */
import type {
  CourseGraph,
  Evidence,
  KnowledgeNode,
  LearnMode,
  LearnView,
  Lecture,
  NodeProgress,
  Plan,
} from '@examgraph/schema';

export interface LearnViewMeta {
  key: LearnView;
  label: string;
  aiGenerated: boolean;
}

export const LEARN_VIEWS: readonly LearnViewMeta[] = [
  { key: 'lecture', label: '讲义', aiGenerated: true },
  { key: 'listen', label: '听讲', aiGenerated: true },
  { key: 'diagram', label: '图表', aiGenerated: true },
  { key: 'source', label: '原页', aiGenerated: false },
  { key: 'practice', label: '练习', aiGenerated: false },
];

export const MISUNDERSTOOD_TAGS = [
  '符号看不懂',
  '步骤跳太快',
  '和前面接不上',
] as const;

export const MIN_PANE_WIDTH = 180;
export const MAX_PANE_WIDTH = 420;
export const DEFAULT_LEFT_WIDTH = 220;
export const DEFAULT_RIGHT_WIDTH = 260;

export interface OutlineItem {
  id: string;
  label: string;
  kind: 'tldr' | 'section' | 'example' | 'pitfalls' | 'hook' | 'selfcheck' | 'summary';
}

export function visibleLearnViews(aiExplainEnabled: boolean): readonly LearnViewMeta[] {
  if (aiExplainEnabled) return LEARN_VIEWS;
  return LEARN_VIEWS.filter((item) => !item.aiGenerated);
}

export function isViewAllowed(view: LearnView, aiExplainEnabled: boolean): boolean {
  return visibleLearnViews(aiExplainEnabled).some((item) => item.key === view);
}

export function modeToView(mode: LearnMode, aiExplainEnabled = true): LearnView {
  if (!aiExplainEnabled) {
    return mode === 'practice' ? 'practice' : 'source';
  }
  switch (mode) {
    case 'listen':
      return 'listen';
    case 'visual':
      return 'diagram';
    case 'practice':
      return 'practice';
    case 'read':
    case 'recall':
      return 'lecture';
  }
}

export function viewToMode(view: LearnView): LearnMode {
  switch (view) {
    case 'listen':
      return 'listen';
    case 'diagram':
      return 'visual';
    case 'practice':
      return 'practice';
    case 'lecture':
    case 'source':
      return 'read';
  }
}

export interface InitialViewOptions {
  aiExplainEnabled: boolean;
  sessionView?: LearnView | null;
  savedProgress?: NodeProgress | null;
  recommendedModes?: readonly LearnMode[] | null;
  preferPractice?: boolean;
}

/**
 * 初始视图优先级（AC2/AC3/AC4）：
 * 1) `?selfcheck=1` 显式直达练习（WEB-06，覆盖既有会话/进度避免「开始自检」落回讲义）
 * 2) 本次会话内用户手动切换（AC4）
 * 3) 服务端已持久化进度：优先 `view`，旧数据回退 `mode`（AC3）
 * 4) 二次判定 `modes[0]` 推荐（AC2）
 * 5) 默认视图（AI 开启→lecture；关闭→source）
 */
export function resolveInitialView(options: InitialViewOptions): LearnView {
  const { aiExplainEnabled, sessionView, savedProgress, recommendedModes, preferPractice } =
    options;
  const fallback: LearnView = aiExplainEnabled ? 'lecture' : 'source';

  if (preferPractice === true) return 'practice';
  if (sessionView !== undefined && sessionView !== null) {
    return isViewAllowed(sessionView, aiExplainEnabled) ? sessionView : fallback;
  }
  if (savedProgress !== undefined && savedProgress !== null) {
    const restored = savedProgress.view ?? modeToView(savedProgress.mode, true);
    if (isViewAllowed(restored, aiExplainEnabled)) return restored;
    return restored === 'practice' ? 'practice' : fallback;
  }
  const primary = recommendedModes?.[0];
  if (primary !== undefined) return modeToView(primary, aiExplainEnabled);
  return fallback;
}

export function clampPaneWidth(
  width: number,
  min = MIN_PANE_WIDTH,
  max = MAX_PANE_WIDTH,
): number {
  if (!Number.isFinite(width)) return min;
  return Math.min(max, Math.max(min, Math.round(width)));
}

export function buildOutlineItems(
  lecture: Lecture | null,
  node: KnowledgeNode | null,
): OutlineItem[] {
  if (lecture !== null) {
    const items: OutlineItem[] = [{ id: 'sec-tldr', label: '一句话结论', kind: 'tldr' }];
    for (const section of lecture.outline) {
      items.push({ id: `sec-${section.id}`, label: section.title, kind: 'section' });
    }
    if (lecture.workedExample !== undefined) {
      items.push({ id: 'sec-example', label: '例题', kind: 'example' });
    }
    items.push({ id: 'sec-pitfalls', label: '常见误区', kind: 'pitfalls' });
    if (lecture.memoryHook !== undefined && lecture.memoryHook.trim() !== '') {
      items.push({ id: 'sec-hook', label: '记忆锚点', kind: 'hook' });
    }
    items.push({ id: 'sec-selfcheck', label: '自检', kind: 'selfcheck' });
    return items;
  }
  if (node !== null) {
    return [{ id: 'sec-summary', label: node.title, kind: 'summary' }];
  }
  return [{ id: 'sec-summary', label: '节点概览', kind: 'summary' }];
}

export function orderedNodeIds(graph: CourseGraph | null, plan: Plan | null): string[] {
  if (graph === null) return [];
  const validIds = new Set(graph.nodes.map((node) => node.id));
  const result: string[] = [];
  const seen = new Set<string>();
  for (const task of plan?.tasks ?? []) {
    if (!validIds.has(task.nodeId) || seen.has(task.nodeId)) continue;
    seen.add(task.nodeId);
    result.push(task.nodeId);
  }
  for (const node of graph.nodes) {
    if (!seen.has(node.id)) {
      seen.add(node.id);
      result.push(node.id);
    }
  }
  return result;
}

export function formatElapsed(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins} 分 ${String(secs).padStart(2, '0')} 秒`;
}

export function formatSourceCoverageBadge(
  lecture: Lecture | null,
): { text: string; degraded: boolean } | null {
  if (lecture === null) return null;
  const pct = Math.round(lecture.sourceCoverage * 100);
  if (lecture.status === 'degraded' || lecture.sourceCoverage < 0.6) {
    return { text: `精简版 · 原文覆盖 ${pct}%`, degraded: true };
  }
  return { text: `原文覆盖 ${pct}%`, degraded: false };
}

export function collectEvidenceRefs(
  node: KnowledgeNode | null,
  lecture: Lecture | null,
): Evidence[] {
  const merged: Evidence[] = [];
  const seen = new Set<string>();
  const pushAll = (items: readonly Evidence[]): void => {
    for (const item of items) {
      const key = `${item.docId}:${item.page}:${[...item.blocks].sort().join(',')}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
    }
  };
  if (node !== null) pushAll(node.evidence);
  if (lecture !== null) {
    for (const sec of lecture.outline) pushAll(sec.evidence);
    if (lecture.workedExample !== undefined) pushAll(lecture.workedExample.evidence);
  }
  return merged;
}
