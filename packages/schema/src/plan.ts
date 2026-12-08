/**
 * §4.1 计划产物：ExplainCard、SprintTask、Plan 及其成员。
 *
 * 与 user.ts 分开放：user.ts 是「用户侧持久化状态」（§3.7），
 * plan.ts 是「引擎计算的产物」（§4.1）。两者生命周期不同。
 */
import { z } from 'zod';

import { LearnModeSchema } from './course.js';
import type { EvidenceSchema } from './doc.js';

export const TaskKindSchema = z.enum(['prereq', 'core', 'practice']);
export type TaskKind = z.infer<typeof TaskKindSchema>;

export const PlanStabilitySchema = z.enum(['robust', 'borderline']);
export type PlanStability = z.infer<typeof PlanStabilitySchema>;

export const DiagramNeedSchema = z.enum(['required', 'optional', 'none']);
export type DiagramNeed = z.infer<typeof DiagramNeedSchema>;

export const LectureStatusBadgeSchema = z.enum(['ready', 'pending', 'degraded']);
export type LectureStatusBadge = z.infer<typeof LectureStatusBadgeSchema>;

export const AudioStatusBadgeSchema = z.enum(['ready', 'pending', 'none']);
export type AudioStatusBadge = z.infer<typeof AudioStatusBadgeSchema>;

export const DeferReasonSchema = z.enum(['low_ratio', 'long_chain', 'low_signal']);
export type DeferReason = z.infer<typeof DeferReasonSchema>;

export const SignalSharesSchema = z.object({
  scope: z.number().min(0).max(1),
  exam: z.number().min(0).max(1),
  homework: z.number().min(0).max(1),
  outline: z.number().min(0).max(1),
});
export type SignalShares = z.infer<typeof SignalSharesSchema>;

export const PrereqRefSchema = z.object({
  nodeId: z.string().min(1),
  minutes: z.number().nonnegative(),
});
export type PrereqRef = z.infer<typeof PrereqRefSchema>;

/** 任务解释卡：为什么这个任务在计划里 */
export const ExplainCardSchema = z.object({
  gain: z.number(),
  minutes: z.number().nonnegative(),
  prereqs: z.array(PrereqRefSchema),
  signals: SignalSharesSchema,
  confidence: z.number().min(0).max(1),
  risk: z.string().optional(),
});
export type ExplainCard = z.infer<typeof ExplainCardSchema>;

/**
 * 今日任务卡（§4.1 PlanTask）。
 * `modes` / `confusion` / `diagram` / `lectureStatus` / `audioStatus`
 * 由 §4.11 的二次判定写入。
 */
export const PlanTaskSchema = z.object({
  id: z.string().min(1),
  nodeId: z.string().min(1),
  day: z.number().int().min(1),
  minutes: z.number().positive(),
  kind: TaskKindSchema,
  gain: z.number(),
  floor: z.boolean(),
  stability: PlanStabilitySchema.optional(),
  explain: ExplainCardSchema,
  /** 推荐学习方式，首位为主 */
  modes: z.array(LearnModeSchema).min(1),
  /** 0~1 */
  confusion: z.number().min(0).max(1),
  diagram: DiagramNeedSchema,
  lectureStatus: LectureStatusBadgeSchema,
  audioStatus: AudioStatusBadgeSchema,
});
export type PlanTask = z.infer<typeof PlanTaskSchema>;

/** §4.1 的 SprintTask 与 PlanTask 结构相同，语义上 sprint 是 tasks 的子集引用 */
export const SprintTaskSchema = PlanTaskSchema;
export type SprintTask = z.infer<typeof SprintTaskSchema>;

export const SprintDeferSchema = z.object({
  nodeId: z.string().min(1),
  reason: DeferReasonSchema,
  explain: ExplainCardSchema,
});
export type SprintDefer = z.infer<typeof SprintDeferSchema>;

export const PlanExpectedSchema = z.object({
  before: z.number(),
  after: z.number(),
  target: z.number(),
  threshold: z.number(),
  feasible: z.boolean(),
});
export type PlanExpected = z.infer<typeof PlanExpectedSchema>;

export const PlanChangesSchema = z.object({
  moved: z.number().int().nonnegative(),
  added: z.number().int().nonnegative(),
  removed: z.number().int().nonnegative(),
});
export type PlanChanges = z.infer<typeof PlanChangesSchema>;

/**
 * §4.11 ConfusionFactors —— 难懂度打分的输入。
 * 全部为 0~1 的归一化量，penalty 例外（可叠加两次 0.25，理论上限 0.5）。
 * 规格写 `clamp(base + f.penalty, 0, 1)`，说明 penalty 允许超出 0~1。`[选定]`
 */
export const ConfusionFactorsSchema = z.object({
  /** norm(difficulty)，1..5 → 0..1 */
  difficulty: z.number().min(0).max(1),
  /** norm(hardDepth)，≥4 记 1 */
  chainDepth: z.number().min(0).max(1),
  /** norm(minutes, 15..90) */
  timeCost: z.number().min(0).max(1),
  /** 1 − p_v */
  unmastered: z.number().min(0).max(1),
  /** (入度 + 出度) / 全课平均度数，clamp 0..1 */
  relationLoad: z.number().min(0).max(1),
  /** 自检未通过 +0.25；用户点"没懂" +0.25 */
  penalty: z.number().min(0).max(0.5),
});
export type ConfusionFactors = z.infer<typeof ConfusionFactorsSchema>;

export const PlanJudgmentSchema = z.object({
  nodeId: z.string().min(1),
  confusion: z.number().min(0).max(1),
  factors: ConfusionFactorsSchema,
  diagram: DiagramNeedSchema,
  modes: z.array(LearnModeSchema).min(1),
});
export type PlanJudgment = z.infer<typeof PlanJudgmentSchema>;

export const PlanDesignSummarySchema = z.object({
  totalNodes: z.number().int().nonnegative(),
  diagramRequired: z.number().int().nonnegative(),
  listenFirst: z.number().int().nonnegative(),
});
export type PlanDesignSummary = z.infer<typeof PlanDesignSummarySchema>;

/** §4.1 PlanDesign —— 二次判定的整体产出 */
export const PlanDesignSchema = z.object({
  judgments: z.array(PlanJudgmentSchema),
  /** 按学习顺序排的待生成图节点 */
  diagramQueue: z.array(z.string().min(1)),
  /** 待生成音频节点 */
  audioQueue: z.array(z.string().min(1)),
  summary: PlanDesignSummarySchema,
});
export type PlanDesign = z.infer<typeof PlanDesignSchema>;

export const PlanSchema = z.object({
  tasks: z.array(PlanTaskSchema),
  sprint: z.array(z.string().min(1)),
  defer: z.array(SprintDeferSchema),
  expected: PlanExpectedSchema,
  changes: PlanChangesSchema.optional(),
  warnings: z.array(z.string()),
  /** 【v2.0】二次判定产出 */
  design: PlanDesignSchema,
});
export type Plan = z.infer<typeof PlanSchema>;

/** §7.1 `POST /courses/:id/plan` 的响应即 Plan；证据字段保留给导出场景 */
export type PlanWithEvidence = Plan & { evidence?: z.infer<typeof EvidenceSchema>[] };
