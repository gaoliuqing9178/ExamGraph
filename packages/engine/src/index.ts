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

// ---- ENGINE-02 闭包比率贪心与 1-swap 局部改进 ----
export { SelectionModel } from './closure.js';
export { selectNodes, selectionGain } from './greedy.js';
export type { SelectInput, SelectPhase, SelectPick, SelectResult, SelectSwap } from './greedy.js';

// ---- ENGINE-03/04 装箱、会话与三档分级 ----
export { packTasks } from './pack.js';
export type { PackInput, PackResult, ScheduledTask } from './pack.js';
export { deriveSessions } from './session.js';
export type { StudySession } from './session.js';
export { DEFER_NOTICE, classifyTiers, floorNodes, planSchedule } from './tiers.js';
export type { ScheduleInput, TierInput } from './tiers.js';

// ---- ENGINE-07 四路权重与总学习耗时 ----
export { fuseWeights } from './weights.js';
export type { FuseWeightsInput, FuseWeightsResult } from './weights.js';
export { estimateDuration, estimateReadingMinutes } from './duration.js';
export type { EstimateDurationInput, DurationEstimate } from './duration.js';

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

// ---- ENGINE-10 排期后二次判定与资产队列 ----
export { confusionFactors, confusionScore, diagramNeed, recommendModes } from './confusion.js';
export type { ConfusionInput } from './confusion.js';
export { designPlan } from './design.js';
export type { DesignInput } from './design.js';

// ---- ENGINE-11 重排稳定性与敏感性分析 ----
export {
  SENSITIVITY_DEFER_RATIO,
  SENSITIVITY_FACTOR_MAX,
  SENSITIVITY_FACTOR_MIN,
  SENSITIVITY_ITERATIONS,
  SENSITIVITY_MUST_RATIO,
  analyzeSensitivity,
  analyzeSensitivityAsync,
  classifySensitivity,
  mulberry32,
  sensitivitySeed,
} from './sensitivity.js';
export type {
  SensitivityAsyncOptions,
  SensitivityNodeResult,
  SensitivityResult,
  SensitivityState,
} from './sensitivity.js';
