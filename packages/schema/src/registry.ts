/**
 * Schema 注册表：JSON Schema 导出的唯一入口（SCHEMA-01 AC3）。
 *
 * 导出脚本与一致性校验都从这里取 schema，
 * 保证「schemas/*.json」与「Zod 即时输出」用的是同一份清单。
 */
import type { z } from 'zod';

import { AudioAssetSchema, AudioSegmentSchema, VoiceProfileSchema } from './audio.js';
import {
  ChapterSchema,
  CourseGraphSchema,
  ExamQuestionSchema,
  HomeworkItemSchema,
  KnowledgeEdgeSchema,
  KnowledgeNodeSchema,
  ScopeSignalSchema,
} from './course.js';
import { DiagramEdgeSchema, DiagramNodeSchema, DiagramSpecSchema } from './diagram.js';
import {
  BBoxSchema,
  DocBlockSchema,
  DocDiagnosticSchema,
  DocPageSchema,
  EvidenceSchema,
} from './doc.js';
import { LectureSchema, LectureSectionSchema } from './lecture.js';
import {
  ConfusionFactorsSchema,
  ExplainCardSchema,
  PlanDesignSchema,
  PlanSchema,
  PlanTaskSchema,
} from './plan.js';
import { QuizItemSchema, QuizItemValidatedSchema } from './quiz.js';
import {
  EdgeEditSchema,
  LearningEventSchema,
  PlanParamsSchema,
  UserEditsSchema,
  UserStudyStateSchema,
} from './user.js';

/** 契约版本：与 CourseGraph.schemaVersion / UserStudyState.schemaVersion 对应 */
export const SCHEMA_VERSION = 2 as const;

export interface SchemaEntry {
  /** 导出文件名（不含 .json） */
  name: string;
  /** Zod schema */
  schema: z.ZodType;
  /** 用途说明，写进生成的 JSON Schema 的 description */
  description: string;
}

/**
 * 需要导出 JSON Schema 的清单。
 * 用途：LLM Structured Output（§5.9 的 `schema: z.ZodType<T>`）与跨语言契约。
 */
export const schemaRegistry: readonly SchemaEntry[] = [
  // §3.2
  { name: 'BBox', schema: BBoxSchema, description: '归一化坐标（原点左上，0~1）' },
  {
    name: 'DocBlock',
    schema: DocBlockSchema,
    description: '课件块：文本/表格/图片/公式/图表/备注',
  },
  {
    name: 'DocDiagnostic',
    schema: DocDiagnosticSchema,
    description: '课件页级解析、OCR 与渲染诊断',
  },
  { name: 'DocPage', schema: DocPageSchema, description: '课件页：含块列表、页面尺寸与可选诊断' },
  { name: 'Evidence', schema: EvidenceSchema, description: '证据：页 + 块引用' },
  // §3.3
  { name: 'Chapter', schema: ChapterSchema, description: '章节' },
  { name: 'KnowledgeNode', schema: KnowledgeNodeSchema, description: '知识点节点' },
  {
    name: 'KnowledgeEdge',
    schema: KnowledgeEdgeSchema,
    description: '先修依赖边（source 是 target 的前置）',
  },
  { name: 'ExamQuestion', schema: ExamQuestionSchema, description: '真题及其分摊' },
  { name: 'ScopeSignal', schema: ScopeSignalSchema, description: '老师划的范围信号' },
  { name: 'HomeworkItem', schema: HomeworkItemSchema, description: '作业题' },
  { name: 'CourseGraph', schema: CourseGraphSchema, description: '课程图谱（schemaVersion = 2）' },
  // §3.4
  { name: 'LectureSection', schema: LectureSectionSchema, description: '讲义段落（强制挂证据）' },
  { name: 'Lecture', schema: LectureSchema, description: '讲义（每知识点一份）' },
  // §3.5
  { name: 'DiagramNode', schema: DiagramNodeSchema, description: '图表节点' },
  { name: 'DiagramEdge', schema: DiagramEdgeSchema, description: '图表边' },
  {
    name: 'DiagramSpec',
    schema: DiagramSpecSchema,
    description: '受约束的图表规格（nodes ≤ 18，edges ≤ 30）',
  },
  // §3.6
  { name: 'AudioSegment', schema: AudioSegmentSchema, description: '逐句时间轴' },
  { name: 'AudioAsset', schema: AudioAssetSchema, description: '音频资产（按内容哈希全局缓存）' },
  { name: 'VoiceProfile', schema: VoiceProfileSchema, description: 'TTS 音色配置' },
  // §3.7
  { name: 'EdgeEdit', schema: EdgeEditSchema, description: '用户对边的编辑动作' },
  { name: 'UserEdits', schema: UserEditsSchema, description: '用户编辑叠加层' },
  {
    name: 'UserStudyState',
    schema: UserStudyStateSchema,
    description: '用户学习状态（schemaVersion = 2）',
  },
  { name: 'LearningEvent', schema: LearningEventSchema, description: '学习事件' },
  // §4.1
  { name: 'PlanParams', schema: PlanParamsSchema, description: '排期参数（13 项，全部必填）' },
  { name: 'ExplainCard', schema: ExplainCardSchema, description: '任务解释卡' },
  { name: 'PlanTask', schema: PlanTaskSchema, description: '今日任务卡' },
  { name: 'ConfusionFactors', schema: ConfusionFactorsSchema, description: '难懂度打分因子' },
  { name: 'PlanDesign', schema: PlanDesignSchema, description: '二次判定产出' },
  { name: 'Plan', schema: PlanSchema, description: '排期结果' },
  // §5.11
  { name: 'QuizItem', schema: QuizItemSchema, description: '题目（基础形状）' },
  {
    name: 'QuizItemValidated',
    schema: QuizItemValidatedSchema,
    description: '题目（含题型交叉约束）',
  },
];

export type SchemaName = (typeof schemaRegistry)[number]['name'];
