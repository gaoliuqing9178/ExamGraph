/**
 * @examgraph/schema —— 前后端与 Agent 共用的唯一事实来源（§3.1 原则 1）。
 *
 * 导出约定：
 * - 每个领域一个模块（doc / course / lecture / diagram / audio / user / quiz）；
 * - 同时导出 Zod schema（运行时校验）与 z.infer 推导类型（编译期）；
 * - 命名：`<Name>Schema` 为 Zod 对象，`<Name>` 为推导类型。
 *
 * 规格未写死、由本实现选定的约束，均在对应模块的注释里标注 `[选定]`。
 */

// ---- §3.2 课件抽象 ----
export {
  BBoxSchema,
  BlockKindSchema,
  BlockRoleSchema,
  DocBlockSchema,
  DocDiagnosticCodeSchema,
  DocDiagnosticSchema,
  DocKindSchema,
  DocPageSchema,
  EvidenceSchema,
} from './doc.js';
export type {
  BBox,
  BlockKind,
  BlockRole,
  DocBlock,
  DocDiagnostic,
  DocDiagnosticCode,
  DocKind,
  DocPage,
  Evidence,
} from './doc.js';

// ---- §3.3 图谱 ----
export {
  ChapterSchema,
  CourseGraphSchema,
  DependencyTypeSchema,
  EdgeOriginSchema,
  ExamQuestionSchema,
  HomeworkItemSchema,
  KnowledgeEdgeSchema,
  KnowledgeNodeSchema,
  LearnModeSchema,
  NodeTypeSchema,
  OverallConfidenceSchema,
  PageSpanSchema,
  ScopeEmphasisSchema,
  ScopeSignalSchema,
  SignalSummarySchema,
  WeightSchema,
  WeightSharesSchema,
} from './course.js';
export type {
  Chapter,
  CourseGraph,
  DependencyType,
  EdgeOrigin,
  ExamQuestion,
  HomeworkItem,
  KnowledgeEdge,
  KnowledgeNode,
  LearnMode,
  NodeType,
  OverallConfidence,
  PageSpan,
  ScopeEmphasis,
  ScopeSignal,
  SignalSummary,
  Weight,
  WeightShares,
} from './course.js';

// ---- §3.4 讲义 ----
export {
  LectureSchema,
  LectureSectionSchema,
  LectureStatusSchema,
  WorkedExampleSchema,
  WorkedExampleStepSchema,
} from './lecture.js';
export type {
  Lecture,
  LectureSection,
  LectureStatus,
  WorkedExample,
  WorkedExampleStep,
} from './lecture.js';

// ---- §3.5 图表 ----
export {
  DIAGRAM_MAX_EDGES,
  DIAGRAM_MAX_NODES,
  DiagramEdgeSchema,
  DiagramKindSchema,
  DiagramLayoutSchema,
  DiagramNodeSchema,
  DiagramShapeSchema,
  DiagramSpecSchema,
  DiagramStatusSchema,
  LayoutBoxSchema,
} from './diagram.js';
export type {
  DiagramEdge,
  DiagramKind,
  DiagramLayout,
  DiagramNode,
  DiagramShape,
  DiagramSpec,
  DiagramStatus,
  LayoutBox,
} from './diagram.js';

// ---- §3.6 音频 ----
export {
  AudioAssetSchema,
  AudioFormatSchema,
  AudioSegmentSchema,
  AudioStatusSchema,
  TTSProviderSchema,
  VoiceProfileSchema,
} from './audio.js';
export type {
  AudioAsset,
  AudioFormat,
  AudioSegment,
  AudioStatus,
  TTSProvider,
  VoiceProfile,
} from './audio.js';

// ---- §3.7 用户侧 + §4.1 计划 ----
export {
  DailyBudgetSchema,
  EdgeEditSchema,
  ExamDateSchema,
  LearnEventActionSchema,
  LearnViewSchema,
  LearningEventSchema,
  NodeProgressSchema,
  NodeStudyStateSchema,
  PlanParamsSchema,
  ScopeTextSchema,
  UserEditsSchema,
  UserStudyStateSchema,
} from './user.js';
export type {
  DailyBudget,
  EdgeEdit,
  LearnEventAction,
  LearnView,
  LearningEvent,
  NodeProgress,
  NodeStudyState,
  PlanParams,
  UserEdits,
  UserStudyState,
} from './user.js';

// ---- §4.1 计划解释卡 ----
export {
  ConfusionFactorsSchema,
  DeferReasonSchema,
  DiagramNeedSchema,
  ExplainCardSchema,
  PlanChangesSchema,
  PlanDesignSchema,
  PlanExpectedSchema,
  PlanSchema,
  PlanStabilitySchema,
  PlanTaskSchema,
  SprintDeferSchema,
  SprintTaskSchema,
  TaskKindSchema,
} from './plan.js';
export type {
  ConfusionFactors,
  DeferReason,
  DiagramNeed,
  ExplainCard,
  PlanChanges,
  PlanDesign,
  PlanExpected,
  Plan,
  PlanStability,
  PlanTask,
  SprintDefer,
  SprintTask,
  TaskKind,
} from './plan.js';

// ---- §5.11 题库 ----
export {
  QuizItemSchema,
  QuizItemValidatedSchema,
  QuizOptionSchema,
  QuizOptionKeySchema,
  QuizQTypeSchema,
  QuizTrustTierSchema,
  QuizUsageSchema,
} from './quiz.js';
export type {
  QuizItem,
  QuizItemValidated,
  QuizOption,
  QuizOptionKey,
  QuizQType,
  QuizTrustTier,
  QuizUsage,
} from './quiz.js';

// ---- 契约版本与 JSON Schema 导出 ----
export { SCHEMA_VERSION, schemaRegistry } from './registry.js';
export type { SchemaEntry, SchemaName } from './registry.js';
