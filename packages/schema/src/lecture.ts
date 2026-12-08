/**
 * §3.4 讲义（Lecture）—— v2.0「能直接学」的核心载体。
 *
 * 结构刻意做成可朗读、可校验的形状：每段强制挂证据，
 * sourceCoverage 由代码计算（§3.4 / ADR-5）。
 */
import { z } from 'zod';

import { EvidenceSchema } from './doc.js';

export const LectureStatusSchema = z.enum(['draft', 'verified', 'degraded']);
export type LectureStatus = z.infer<typeof LectureStatusSchema>;

export const LectureSectionSchema = z.object({
  id: z.string().min(1),
  /** 小标题，口语化（会直接进 TTS 口播稿） */
  title: z.string().min(1),
  /** 2–5 句，纯文本，不含 Markdown 语法符号 */
  body: z.string().min(1),
  /** 可选：LaTeX，展示用 */
  formula: z.string().optional(),
  /** 可选：formula 的口语读法 */
  speech: z.string().optional(),
  /** 必填，至少 1 条（ADR-5：讲义是最容易被幻觉污染的地方） */
  evidence: z.array(EvidenceSchema).min(1),
});
export type LectureSection = z.infer<typeof LectureSectionSchema>;

export const WorkedExampleStepSchema = z.object({
  text: z.string().min(1),
  formula: z.string().optional(),
});
export type WorkedExampleStep = z.infer<typeof WorkedExampleStepSchema>;

export const WorkedExampleSchema = z.object({
  stem: z.string().min(1),
  /** 3–6 步 */
  steps: z.array(WorkedExampleStepSchema).min(3).max(6),
  answer: z.string().min(1),
  evidence: z.array(EvidenceSchema),
});
export type WorkedExample = z.infer<typeof WorkedExampleSchema>;

export const LectureSchema = z.object({
  nodeId: z.string().min(1),
  /** 用于 TTS / 图表的缓存键 */
  contentHash: z.string().min(1),
  /** 一句话结论 */
  tldr: z.string().min(1),
  /** 3–6 段 */
  outline: z.array(LectureSectionSchema).min(3).max(6),
  workedExample: WorkedExampleSchema.optional(),
  /** 2–4 条常见错误 */
  pitfalls: z.array(z.string().min(1)).min(2).max(4),
  /** 一句话记忆锚点，杜绝编造口诀 */
  memoryHook: z.string().optional(),
  /** 3 个费曼式自问（不判分） */
  selfCheck: z.array(z.string().min(1)).length(3),
  /** 0~1，由代码计算，见 §3.4 */
  sourceCoverage: z.number().min(0).max(1),
  status: LectureStatusSchema,
});
export type Lecture = z.infer<typeof LectureSchema>;
