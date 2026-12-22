/**
 * §3.7 用户侧：UserEdits / UserStudyState / LearningEvent，以及 §4.1 的 PlanParams。
 *
 * 原则（§3.1 原则 4）：用户侧只写 UserEdits 与 UserStudyState，共享图谱只读。
 */
import { z } from 'zod';

import { DependencyTypeSchema, KnowledgeEdgeSchema, LearnModeSchema } from './course.js';
import { ConfusionFactorsSchema, DiagramNeedSchema, PlanSchema } from './plan.js';

/** §4.1 PlanParams —— 13 个参数。**已裁决：全部必填**，默认值由调用方显式给出。 */
export const PlanParamsSchema = z.object({
  target: z.union([z.literal(60), z.literal(80), z.literal(90)]),
  /** p′：0.70 / 0.85 / 0.92 */
  pPost: z.number().min(0).max(1),
  /** 全红基线 0.15 */
  pFloor: z.number().min(0).max(1),
  /** target = 60 时 5，其余 0 */
  margin: z.number().nonnegative(),
  softMode: z.enum(['discount', 'promote']),
  softDiscount: z.number().min(0).max(1),
  /** 每日缓冲 0.10 */
  bufferRatio: z.number().min(0).max(1),
  minChunk: z.number().positive(),
  splitThreshold: z.number().positive(),
  stabilityBoost: z.number().positive(),
  swapRounds: z.number().int().nonnegative(),
  /** 【v2.0】0.62，见 §4.11 */
  confusionThreshold: z.number().min(0).max(1),
  /** 【v2.0】每门课最多生成的图表数，默认 24 */
  diagramBudget: z.number().int().nonnegative(),
});
export type PlanParams = z.infer<typeof PlanParamsSchema>;

/** §4.1 写死的默认参数值，供调用方填充必填字段 */
export const PLAN_PARAM_DEFAULTS: PlanParams = {
  target: 80,
  pPost: 0.85,
  pFloor: 0.15,
  margin: 0,
  softMode: 'discount',
  softDiscount: 0.15,
  bufferRatio: 0.1,
  minChunk: 15,
  splitThreshold: 60,
  stabilityBoost: 1.15,
  swapRounds: 50,
  confusionThreshold: 0.62,
  diagramBudget: 24,
};

export const EdgeEditSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('confirm') }),
  z.object({ action: z.literal('delete') }),
  z.object({ action: z.literal('reverse') }),
  z.object({ action: z.literal('setType'), type: DependencyTypeSchema }),
]);
export type EdgeEdit = z.infer<typeof EdgeEditSchema>;

export const NodeEditSchema = z.object({
  minutes: z.number().positive().optional(),
  weight: z.number().min(0).max(100).optional(),
});
export type NodeEdit = z.infer<typeof NodeEditSchema>;

/** 用户改动存为叠加层，共享图谱不被污染，可撤销、可导出（ADR-9） */
export const UserEditsSchema = z.object({
  edges: z.record(z.string(), EdgeEditSchema),
  addedEdges: z.array(KnowledgeEdgeSchema),
  nodes: z.record(z.string(), NodeEditSchema),
  forcedInclude: z.array(z.string().min(1)),
  /** 用户手动覆写难懂判定：'force_on' 生成图，'force_off' 不生成 */
  diagramOverride: z.record(z.string(), z.enum(['force_on', 'force_off'])),
});
export type UserEdits = z.infer<typeof UserEditsSchema>;

export const NodeStudyStateSchema = z.object({
  /** 掌握度 p_v */
  p: z.number().min(0).max(1),
  source: z.enum(['default', 'quiz', 'manual', 'completed']),
  updatedAt: z.string().min(1),
});
export type NodeStudyState = z.infer<typeof NodeStudyStateSchema>;

export const DailyBudgetSchema = z.object({
  /** YYYY-MM-DD */
  date: z.string().min(1),
  /** FR-07：每日预算 ≥ 30 分钟 */
  minutes: z.number().int().min(30),
});
export type DailyBudget = z.infer<typeof DailyBudgetSchema>;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/u;

function isCalendarDate(value: string): boolean {
  const match = ISO_DATE.exec(value);
  if (match === null) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * 考试日期（D4 裁决，2026-12-18）：`YYYY-MM-DD` 且须为真实日历日期。
 * 属于 `UserStudyState` 的可选字段，旧数据省略时保持兼容。
 */
export const ExamDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/u, 'examDate 必须为 YYYY-MM-DD')
  .refine(isCalendarDate, 'examDate 不是真实日历日期');

/** 范围原文（D4 裁决，2026-12-18）：可选的用户粘贴文本。 */
export const ScopeTextSchema = z.string();

/** 学习页五视图（D4 裁决 2026-12-21）：最小向后兼容扩展，不改 DB learn_mode 枚举 */
export const LearnViewSchema = z.enum(['lecture', 'listen', 'diagram', 'source', 'practice']);
export type LearnView = z.infer<typeof LearnViewSchema>;

export const NodeProgressSchema = z.object({
  mode: LearnModeSchema,
  /** 可选五视图标识（source 同步写 mode='read'；旧数据缺省按 mode 映射） */
  view: LearnViewSchema.optional(),
  sectionId: z.string().optional(),
  scrollY: z.number().optional(),
  audioMs: z.number().nonnegative().optional(),
});
export type NodeProgress = z.infer<typeof NodeProgressSchema>;

export const UserStudyStateSchema = z.object({
  schemaVersion: z.literal(2),
  courseId: z.string().min(1),
  target: z.union([z.literal(60), z.literal(80), z.literal(90)]),
  dailyBudget: z.array(DailyBudgetSchema),
  /** D4 裁决（2026-12-18）：考试日期与范围原文由 state 读写持久化 */
  examDate: ExamDateSchema.optional(),
  scopeText: ScopeTextSchema.optional(),
  nodeStates: z.record(z.string(), NodeStudyStateSchema),
  done: z.array(z.string().min(1)),
  edits: UserEditsSchema,
  params: PlanParamsSchema.partial(),
  /** 学习进度：记住每个节点停在哪一段、哪个视图（FR-15） */
  progress: z.record(z.string(), NodeProgressSchema),
});
export type UserStudyState = z.infer<typeof UserStudyStateSchema>;

export const LearnEventActionSchema = z.enum([
  'open',
  'view',
  'audio_play',
  'audio_end',
  'diagram_view',
  'practice',
  'complete',
]);
export type LearnEventAction = z.infer<typeof LearnEventActionSchema>;

/** 学习事件：既是进度，也是 §9.4 的效果证据 */
export const LearningEventSchema = z.object({
  id: z.string().min(1),
  userId: z.string().min(1),
  courseId: z.string().min(1),
  nodeId: z.string().min(1),
  mode: LearnModeSchema,
  action: LearnEventActionSchema,
  seconds: z.number().nonnegative(),
  at: z.string().min(1),
});
export type LearningEvent = z.infer<typeof LearningEventSchema>;

/**
 * `POST /courses/:id/plan` 的请求体（§7.1）：`{ state, params }`。
 * state 是完整的 UserStudyState，params 是完整 PlanParams（已裁决必填）。
 */
export const PlanRequestSchema = z.object({
  state: UserStudyStateSchema,
  params: PlanParamsSchema,
});
export type PlanRequest = z.infer<typeof PlanRequestSchema>;

/** `POST /courses/:id/plan/dry-run` 的响应：Plan + dry-run 标记（§7.1） */
export const PlanDryRunSchema = PlanSchema.extend({ dryRun: z.literal(true) });
export type PlanDryRun = z.infer<typeof PlanDryRunSchema>;

// 重新导出，供 user.ts 的消费者一次性拿到判定相关类型
export { ConfusionFactorsSchema, DiagramNeedSchema };
export type { ConfusionFactors, DiagramNeed } from './plan.js';
