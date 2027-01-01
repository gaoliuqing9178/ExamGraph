/**
 * @examgraph/eval —— 评估 CLI：P/R/F1、预置课程校验。
 */
export const EVAL_PACKAGE = '@examgraph/eval' as const;

export {
  validatePreset,
  scoreGraph,
  isPresetInput,
  type GraphMetric,
  type GraphScore,
  type PresetStats,
  type PresetValidationResult,
} from './preset.js';
