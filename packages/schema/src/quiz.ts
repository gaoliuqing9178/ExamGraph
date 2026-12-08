/**
 * §5.11 题库（QuizItem）与三级可信标注。
 *
 * 三级准入：
 * 1. human_verified    人工审核或开放授权题库，答案 100% 可靠
 * 2. template_generated 代码参数化模板 + 脚本算精确答案（计算型优先）
 * 3. ai_dual_verified  双通道独立解题一致才入库
 */
import { z } from 'zod';

import { EvidenceSchema } from './doc.js';

export const QuizTrustTierSchema = z.enum([
  'human_verified',
  'template_generated',
  'ai_dual_verified',
]);
export type QuizTrustTier = z.infer<typeof QuizTrustTierSchema>;

export const QuizQTypeSchema = z.enum(['single_choice', 'true_false', 'numeric_fill']);
export type QuizQType = z.infer<typeof QuizQTypeSchema>;

/** 【v2.0】微测 / 随堂 / 自检 */
export const QuizUsageSchema = z.enum(['diagnostic', 'inline', 'selfcheck']);
export type QuizUsage = z.infer<typeof QuizUsageSchema>;

export const QuizOptionKeySchema = z.enum(['A', 'B', 'C', 'D']);
export type QuizOptionKey = z.infer<typeof QuizOptionKeySchema>;

export const QuizOptionSchema = z.object({
  key: QuizOptionKeySchema,
  text: z.string().min(1),
});
export type QuizOption = z.infer<typeof QuizOptionSchema>;

export const QuizItemSchema = z.object({
  id: z.string().min(1),
  courseId: z.string().min(1),
  chapterId: z.string().min(1),
  nodeId: z.string().min(1),
  qtype: QuizQTypeSchema,
  stem: z.string().min(1),
  options: z.array(QuizOptionSchema).optional(),
  answerKey: z.string().min(1),
  /** 默认 1e-2 或相对 1% */
  numericTolerance: z.number().positive().optional(),
  explanation: z.string(),
  evidence: z.array(EvidenceSchema),
  trustTier: QuizTrustTierSchema,
  usage: QuizUsageSchema,
});
export type QuizItem = z.infer<typeof QuizItemSchema>;

/**
 * 题型相关的交叉约束（规格未明写，但判分逻辑 §5.11 依赖）：
 * - single_choice 必须带 options（否则无法作答）
 * - numeric_fill 必须带 numericTolerance（否则判分无依据）
 * - true_false 不需要 options（答案键为 "true"/"false"）
 *
 * 用 superRefine 而非 discriminatedUnion：保持对外形状与规格 §5.11 的
 * 单一 interface 一致，避免引入规格没有的包装字段。`[选定]`
 */
export const QuizItemValidatedSchema = QuizItemSchema.superRefine((item, ctx) => {
  if (item.qtype === 'single_choice' && (item.options === undefined || item.options.length < 2)) {
    ctx.addIssue({
      code: 'custom',
      path: ['options'],
      message: 'single_choice 至少需要 2 个选项',
    });
  }
  if (item.qtype === 'numeric_fill' && item.numericTolerance === undefined) {
    ctx.addIssue({
      code: 'custom',
      path: ['numericTolerance'],
      message: 'numeric_fill 必须给出 numericTolerance',
    });
  }
  if (item.qtype === 'true_false' && !['true', 'false'].includes(item.answerKey)) {
    ctx.addIssue({
      code: 'custom',
      path: ['answerKey'],
      message: 'true_false 的 answerKey 必须是 "true" 或 "false"',
    });
  }
});
export type QuizItemValidated = z.infer<typeof QuizItemValidatedSchema>;
