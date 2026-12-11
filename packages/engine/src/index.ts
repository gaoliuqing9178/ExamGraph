/**
 * @examgraph/engine —— 纯函数规划引擎（无 IO、无时间、无随机）。
 * INFRA-01 阶段仅提供占位导出；算法实现由 ENGINE-* 交付。
 */
export const ENGINE_PACKAGE = '@examgraph/engine' as const;

// ---- ENGINE-01 有效图合成与编辑期无环校验 ----
export { detectCycle, topologicalOrder } from './cycle.js';
export type { EdgeEndpoints, TopologicalOrder } from './cycle.js';
export {
  LOW_CONFIDENCE_THRESHOLD,
  applyUserEdits,
  buildEffectiveGraph,
  createEffectiveGraphCache,
  effectiveGraphHash,
  previewUserEdits,
} from './effective-graph.js';
export type {
  EditPreview,
  EffectiveEdge,
  EffectiveGraph,
  EffectiveGraphCache,
  EffectiveGraphOptions,
} from './effective-graph.js';

// ---- ENGINE-08 掌握度更新规则 ----
export {
  HEARD_RATIO,
  applyHardPrereqCap,
  applyMasteryEvent,
  displayMastery,
  initializeFromQuiz,
  interpolateUntested,
  isHeard,
  quizPosterior,
} from './mastery.js';
export type {
  MasteryContext,
  MasteryEvent,
  MasterySignals,
  MasterySnapshot,
  MasteryUpdateResult,
  QuizInitInput,
} from './mastery.js';

// ---- ENGINE-09 确定性判分 ----
export {
  defaultNumericTolerance,
  grade,
  normalizeAnswer,
  withDefaultNumericTolerance,
} from './grade.js';
export type { GradeResult } from './grade.js';
