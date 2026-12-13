/**
 * @examgraph/media —— TTS 适配、时间轴对齐、DiagramSpec 校验与布局、SVG 导出。
 *
 * INFRA-01 阶段仅提供占位导出；TTS 与布局由 MEDIA-01/03 交付，
 * DiagramSpec C1–C4 校验器由 MEDIA-04 交付。
 */
export const MEDIA_PACKAGE = '@examgraph/media' as const;

export {
  ANCHOR_RATE_MIN,
  EXCEPTION_LABELS,
  MAX_LABEL_LENGTH,
  validateDiagramSpec,
} from './diagram/validate.js';
export type {
  DiagramUnresolved,
  DiagramValidationContext,
  DiagramValidationResult,
  DiagramViolation,
  DiagramViolationAxis,
} from './diagram/validate.js';
