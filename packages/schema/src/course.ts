/**
 * §3.3 图谱：CourseGraph 及其成员。
 *
 * 字段与规格 §3.3 逐条对应。规格未写死的约束标注 `[选定]`。
 */
import { z } from 'zod';

import { DocKindSchema, EvidenceSchema } from './doc.js';

export const NodeTypeSchema = z.enum(['concept', 'calculation', 'derivation', 'comprehensive']);
export type NodeType = z.infer<typeof NodeTypeSchema>;

/** related 仅展示，永不参与约束（§4.3） */
export const DependencyTypeSchema = z.enum(['hard', 'soft', 'related']);
export type DependencyType = z.infer<typeof DependencyTypeSchema>;

/** 学习方式：由二次判定（§4.11）分配 */
export const LearnModeSchema = z.enum(['read', 'listen', 'visual', 'practice', 'recall']);
export type LearnMode = z.infer<typeof LearnModeSchema>;

export const EdgeOriginSchema = z.enum(['llm', 'rule', 'golden', 'user']);
export type EdgeOrigin = z.infer<typeof EdgeOriginSchema>;

export const OverallConfidenceSchema = z.enum(['low', 'medium', 'high']);
export type OverallConfidence = z.infer<typeof OverallConfidenceSchema>;

export const ScopeEmphasisSchema = z.enum(['in', 'key']);
export type ScopeEmphasis = z.infer<typeof ScopeEmphasisSchema>;

export const ChapterSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  order: z.number().int().min(0),
});
export type Chapter = z.infer<typeof ChapterSchema>;

/** 节点覆盖的页区间，1-based 且 from ≤ to `[选定]` */
export const PageSpanSchema = z
  .object({
    docId: z.string().min(1),
    from: z.number().int().min(1),
    to: z.number().int().min(1),
  })
  .refine((v) => v.from <= v.to, { message: 'pageSpan.from 不能大于 to', path: ['from'] });
export type PageSpan = z.infer<typeof PageSpanSchema>;

/**
 * 四类信号的权重占比。
 *
 * 规格 §3.3 未说明是否必须归一化。**已裁决：不强制求和，只限制每个值 ∈ [0,1]**，
 * 归一化由引擎层在计算时完成（§4.7 的 D_k 归一化）。
 * 这样允许中间态存在，schema 不会拒掉合法的中间产物。
 */
export const WeightSharesSchema = z.object({
  scope: z.number().min(0).max(1),
  exam: z.number().min(0).max(1),
  homework: z.number().min(0).max(1),
  outline: z.number().min(0).max(1),
});
export type WeightShares = z.infer<typeof WeightSharesSchema>;

export const WeightSchema = z.object({
  /** w_v，全图求和 = 100（§4.2）。单节点不校验全局和，由图级校验负责 `[选定]` */
  value: z.number().min(0).max(100),
  confidence: z.number().min(0).max(1),
  shares: WeightSharesSchema,
});
export type Weight = z.infer<typeof WeightSchema>;

export const TermSchema = z.object({
  term: z.string().min(1),
  def: z.string(),
});
export type Term = z.infer<typeof TermSchema>;

/** 难度 1..5，规格写死为整数字面量联合 */
export const DifficultySchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
]);
export type Difficulty = z.infer<typeof DifficultySchema>;

export const KnowledgeNodeSchema = z.object({
  id: z.string().min(1),
  chapterId: z.string().min(1),
  title: z.string().min(1),
  summary: z.string(),
  nodeType: NodeTypeSchema,
  difficulty: DifficultySchema,
  pageSpan: PageSpanSchema,
  /** c_v，见 §4.7 */
  minutes: z.number().positive(),
  weight: WeightSchema,
  /** 至少 1 条合法证据（FR-04 验收项） */
  evidence: z.array(EvidenceSchema).min(1),
  /** 术语表，讲义与图表锚定校验的词典 */
  terms: z.array(TermSchema),
});
export type KnowledgeNode = z.infer<typeof KnowledgeNodeSchema>;

export const KnowledgeEdgeSchema = z.object({
  id: z.string().min(1),
  /** source 是 target 的前置 */
  source: z.string().min(1),
  target: z.string().min(1),
  type: DependencyTypeSchema,
  confidence: z.number().min(0).max(1),
  why: z.string(),
  evidence: z.array(EvidenceSchema),
  origin: EdgeOriginSchema,
});
export type KnowledgeEdge = z.infer<typeof KnowledgeEdgeSchema>;

export const ExamAllocationSchema = z.object({
  nodeId: z.string().min(1),
  share: z.number().min(0).max(1),
  confidence: z.number().min(0).max(1),
});
export type ExamAllocation = z.infer<typeof ExamAllocationSchema>;

export const ExamQuestionSchema = z.object({
  id: z.string().min(1),
  examId: z.string().min(1),
  year: z.number().int().optional(),
  questionNo: z.string(),
  qtype: z.string().min(1),
  totalScore: z.number().nonnegative(),
  text: z.string(),
  allocations: z.array(ExamAllocationSchema),
});
export type ExamQuestion = z.infer<typeof ExamQuestionSchema>;

export const ScopeMatchSchema = z.object({
  nodeId: z.string().min(1),
  emphasis: ScopeEmphasisSchema,
  confidence: z.number().min(0).max(1),
});
export type ScopeMatch = z.infer<typeof ScopeMatchSchema>;

export const ScopeSignalSchema = z.object({
  id: z.string().min(1),
  rawText: z.string(),
  matches: z.array(ScopeMatchSchema),
});
export type ScopeSignal = z.infer<typeof ScopeSignalSchema>;

export const HomeworkItemSchema = z.object({
  id: z.string().min(1),
  text: z.string(),
  nodeIds: z.array(z.string().min(1)),
});
export type HomeworkItem = z.infer<typeof HomeworkItemSchema>;

export const DocMetaSchema = z.object({
  docId: z.string().min(1),
  name: z.string().min(1),
  kind: DocKindSchema,
  pages: z.number().int().min(1),
  sha256: z.string().min(1),
  /**
   * 页面比例失配标记（§3.2）：
   * |slideAspect − pdfAspect| / slideAspect > 1% 时为 true，
   * 证据面板退化为「整页渲染 + 原文块列表高亮」，不画 bbox 框。
   */
  layoutMismatch: z.boolean(),
});
export type DocMeta = z.infer<typeof DocMetaSchema>;

export const SignalSummarySchema = z.object({
  examCount: z.number().int().nonnegative(),
  hasScope: z.boolean(),
  hasHomework: z.boolean(),
  overallConfidence: OverallConfidenceSchema,
});
export type SignalSummary = z.infer<typeof SignalSummarySchema>;

export const PipelineInfoSchema = z.object({
  promptVersion: z.string().min(1),
  models: z.record(z.string(), z.string()),
  generatedAt: z.string().min(1),
});
export type PipelineInfo = z.infer<typeof PipelineInfoSchema>;

export const CourseGraphSchema = z.object({
  /** 规格写死为字面量 2 */
  schemaVersion: z.literal(2),
  courseId: z.string().min(1),
  name: z.string().min(1),
  license: z.string(),
  docs: z.array(DocMetaSchema),
  chapters: z.array(ChapterSchema),
  nodes: z.array(KnowledgeNodeSchema),
  edges: z.array(KnowledgeEdgeSchema),
  exams: z.array(ExamQuestionSchema),
  scope: z.array(ScopeSignalSchema),
  homework: z.array(HomeworkItemSchema),
  signalSummary: SignalSummarySchema,
  pipeline: PipelineInfoSchema.optional(),
});
export type CourseGraph = z.infer<typeof CourseGraphSchema>;
