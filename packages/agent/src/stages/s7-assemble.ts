/**
 * AGENT-07 S7 —— 图谱装配与发布（§5.4、§5.3）。
 *
 * - `assembleCourseGraph`：纯装配，调用 S7 权重/估时后以 SCHEMA-01 的 `CourseGraphSchema`
 *   做最终校验，任何字段不合契约都会拒绝发布。
 * - `runS7Pipeline`：可选先跑纯代码 S5（提供 pages 时），再跑 S6，再组装并发布图谱。
 *   若 S6 模型调用遇到 TOKEN_BUDGET_EXCEEDED 熔断，立即停止后续模型调用（注入熔断器保证
 *   底层客户端只被调用一次），丢弃不完整信号并用大纲兜底交付合法图谱；没有可交付节点时
 *   记录失败/待补且不返回图谱（status=failed，published=false）。上游渲染不可用/局部坏页
 *   诊断与告警随图谱一并返回。
 */
import type {
  Chapter,
  CourseGraph,
  DocPage,
  ExamQuestion,
  HomeworkItem,
  KnowledgeEdge,
  KnowledgeNode,
  ScopeSignal,
  SignalSummary,
} from '@examgraph/schema';
import { CourseGraphSchema } from '@examgraph/schema';

import { ModelFailure } from '../llm/client.js';
import type { S6Input, S6Node } from './s6-signals.js';
import { alignSignals } from './s6-signals.js';
import {
  validateGraph,
  type S5Chapter,
  type S5ConfidenceAdjustment,
  type S5MergeGroup,
  type S5PendingNode,
} from './s5-validate.js';
import type { StageClient, StageJob } from './common.js';
import {
  computeWeightsAndMinutes,
  type S7NodeInput,
  type S7PracticeInput,
  type S7WeightsResult,
} from './s7-weights.js';

export const S7_PIPELINE_VERSION = 's7_v1';

export type S7DocMeta = CourseGraph['docs'][number];
export type S7PipelineInfo = NonNullable<CourseGraph['pipeline']>;

export interface S7AssembleInput {
  courseId: string;
  name: string;
  license: string;
  docs: readonly S7DocMeta[];
  chapters: readonly Chapter[];
  nodes: readonly S7NodeInput[];
  edges: readonly KnowledgeEdge[];
  exams: readonly ExamQuestion[];
  scope: readonly ScopeSignal[];
  homework: readonly HomeworkItem[];
  signalSummary: SignalSummary;
  referenceYear: number;
  scopeConfirmed?: boolean;
  confidenceAdjustments?: readonly Pick<S5ConfidenceAdjustment, 'nodeId' | 'factor'>[];
  mergeGroups?: readonly Pick<S5MergeGroup, 'primaryId' | 'mergedIds'>[];
  practice?: S7PracticeInput;
  pipeline: S7PipelineInfo;
  warnings?: readonly string[];
}

export interface S7AssembleResult {
  graph: CourseGraph;
  pipeline: S7PipelineInfo;
  warnings: string[];
  weights: S7WeightsResult;
  weightSum: number;
}

export interface S7SignalInput {
  examsText?: string;
  scopeText?: string;
  homeworkText?: string;
  examId?: string;
  examYear?: number;
  scopeConfirmed?: boolean;
}

export interface S7PipelineInput {
  courseId: string;
  name: string;
  license: string;
  docs: readonly S7DocMeta[];
  chapters: readonly Chapter[];
  nodes: readonly S7NodeInput[];
  edges?: readonly KnowledgeEdge[];
  pages?: readonly DocPage[];
  s5Chapters?: readonly S5Chapter[];
  signals?: S7SignalInput;
  referenceYear: number;
  pipeline: S7PipelineInfo;
  client?: StageClient;
  job?: StageJob;
  upstreamWarnings?: readonly string[];
  practice?: S7PracticeInput;
  budgetExhausted?: boolean;
}

export interface S7PublishFailure {
  code: 'NO_VALID_NODES';
  message: string;
  pendingNodeIds: string[];
}

export interface S7PipelineStats {
  inputNodeCount: number;
  publishedNodeCount: number;
  llmCalls: number;
  budgetExceeded: boolean;
}

export interface S7PipelineResult {
  status: 'published' | 'failed';
  published: boolean;
  graph?: CourseGraph;
  pipeline?: S7PipelineInfo;
  warnings: string[];
  pendingNodes: S5PendingNode[];
  failure?: S7PublishFailure;
  weightSum?: number;
  stats: S7PipelineStats;
}

export function emptySignalSummary(): SignalSummary {
  return {
    examCount: 0,
    hasScope: false,
    hasHomework: false,
    overallConfidence: 'low',
  };
}

function uniqueWarnings(items: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    if (item === '' || seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
}

function isBudgetError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.message === 'TOKEN_BUDGET_EXCEEDED' ||
      error.message.includes('TOKEN_BUDGET_EXCEEDED'))
  );
}

/**
 * 纯装配：计算权重/估时，构造 KnowledgeNode，经 `CourseGraphSchema.parse` 校验后返回。
 * 入参不修改；无节点或 schema 不通过时抛出异常（不发布非法图谱）。
 */
export function assembleCourseGraph(input: S7AssembleInput): S7AssembleResult {
  if (input.nodes.length === 0) {
    throw new Error('S7: 没有可发布的节点');
  }
  const weightResult = computeWeightsAndMinutes({
    nodes: input.nodes,
    exams: input.exams,
    scope: input.scope,
    homework: input.homework,
    scopeConfirmed: input.scopeConfirmed ?? false,
    referenceYear: input.referenceYear,
    ...(input.confidenceAdjustments === undefined
      ? {}
      : { confidenceAdjustments: input.confidenceAdjustments }),
    ...(input.mergeGroups === undefined ? {} : { mergeGroups: input.mergeGroups }),
    ...(input.practice === undefined ? {} : { practice: input.practice }),
  });
  const nodes: KnowledgeNode[] = input.nodes.map((node) => {
    const weight = weightResult.weights[node.id];
    const minutes = weightResult.minutes[node.id];
    if (weight === undefined || minutes === undefined) {
      throw new Error(`S7: 节点 ${node.id} 缺少权重或耗时`);
    }
    return {
      id: node.id,
      chapterId: node.chapterId,
      title: node.title,
      summary: node.summary,
      nodeType: node.nodeType,
      difficulty: node.difficulty,
      pageSpan: node.pageSpan,
      minutes,
      weight,
      evidence: node.evidence,
      terms: node.terms,
    };
  });
  const graph = CourseGraphSchema.parse({
    schemaVersion: 2,
    courseId: input.courseId,
    name: input.name,
    license: input.license,
    docs: input.docs,
    chapters: input.chapters,
    nodes,
    edges: input.edges,
    exams: input.exams,
    scope: input.scope,
    homework: input.homework,
    signalSummary: input.signalSummary,
    pipeline: input.pipeline,
  });
  return {
    graph,
    pipeline: input.pipeline,
    warnings: uniqueWarnings([...(input.warnings ?? []), ...weightResult.warnings]),
    weights: weightResult,
    weightSum: weightResult.totalWeight,
  };
}

/**
 * 执行（可选 S5）→ S6 → S7 的图谱发布流程；模型熔断时用大纲兜底，无可交付节点时不发布。
 */
export async function runS7Pipeline(input: S7PipelineInput): Promise<S7PipelineResult> {
  const warnings: string[] = [];
  const addWarnings = (items: readonly string[]): void => {
    for (const item of items) {
      if (item !== '' && !warnings.includes(item)) warnings.push(item);
    }
  };
  addWarnings(input.upstreamWarnings ?? []);
  for (const doc of input.docs) {
    if (doc.layoutMismatch) {
      addWarnings([
        `S1: 文档 ${doc.name}（${doc.docId}）长宽比失配超过 1%，已禁用 bbox 高亮，改为整页与块文本列表`,
      ]);
    }
  }
  for (const page of input.pages ?? []) {
    for (const diagnostic of page.diagnostics ?? []) {
      addWarnings([
        `S1: ${page.docId} 第 ${page.page} 页 ${diagnostic.code}${
          diagnostic.message === undefined ? '' : `：${diagnostic.message}`
        }`,
      ]);
    }
  }

  const inputNodeCount = input.nodes.length;
  if (inputNodeCount === 0) {
    const message = 'S7: 没有可交付的有效节点，已记录失败/待补，不发布图谱';
    addWarnings([message]);
    return {
      status: 'failed',
      published: false,
      warnings,
      pendingNodes: [],
      failure: { code: 'NO_VALID_NODES', message, pendingNodeIds: [] },
      stats: {
        inputNodeCount: 0,
        publishedNodeCount: 0,
        llmCalls: 0,
        budgetExceeded: input.budgetExhausted === true,
      },
    };
  }

  let s5Nodes: S7NodeInput[] = [...input.nodes];
  let edges: KnowledgeEdge[] = [...(input.edges ?? [])];
  let adjustments: readonly Pick<S5ConfidenceAdjustment, 'nodeId' | 'factor'>[] = [];
  let mergeGroups: readonly Pick<S5MergeGroup, 'primaryId' | 'mergedIds'>[] = [];
  let pendingNodes: S5PendingNode[] = [];
  if (input.pages !== undefined) {
    const s5 = validateGraph({
      nodes: s5Nodes,
      edges,
      pages: input.pages,
      ...(input.s5Chapters === undefined ? {} : { chapters: input.s5Chapters }),
    });
    s5Nodes = s5.nodes;
    edges = s5.edges;
    adjustments = s5.confidenceAdjustments;
    mergeGroups = s5.mergeGroups;
    pendingNodes = s5.pendingNodes;
    addWarnings(s5.warnings);
    if (s5Nodes.length === 0) {
      const message = `S7: ${pendingNodes.length} 个节点无有效依据，没有可交付节点，已记录待补且不发布图谱`;
      addWarnings([message]);
      return {
        status: 'failed',
        published: false,
        warnings,
        pendingNodes,
        failure: {
          code: 'NO_VALID_NODES',
          message,
          pendingNodeIds: pendingNodes.map((pending) => pending.id),
        },
        stats: {
          inputNodeCount,
          publishedNodeCount: 0,
          llmCalls: 0,
          budgetExceeded: input.budgetExhausted === true,
        },
      };
    }
  }

  const signals = input.signals;
  const hasSignalText =
    signals !== undefined &&
    [signals.examsText, signals.scopeText, signals.homeworkText].some(
      (text) => (text ?? '').trim() !== '',
    );
  let exams: ExamQuestion[] = [];
  let scope: ScopeSignal[] = [];
  let homework: HomeworkItem[] = [];
  let signalSummary: SignalSummary = emptySignalSummary();
  let budgetExceeded = input.budgetExhausted === true;
  let llmCalls = 0;

  if (budgetExceeded) {
    addWarnings(['S7: TOKEN_BUDGET_EXCEEDED，停止后续模型调用，跳过 S6 信号并用大纲兜底发布']);
  } else if (hasSignalText) {
    const client = input.client;
    if (client === undefined) {
      addWarnings(['S7: 提供了信号文本但缺少模型客户端，跳过 S6 并用大纲兜底']);
    } else {
      const job: StageJob = input.job ?? {
        courseId: input.courseId,
        jobId: `s7:${input.courseId}`,
      };
      let underlyingCalls = 0;
      let tripped = false;
      const breaker: StageClient = {
        async request(scopeArg, request) {
          if (tripped) throw new ModelFailure('TOKEN_BUDGET_EXCEEDED');
          underlyingCalls += 1;
          try {
            return await client.request(scopeArg, request);
          } catch (error) {
            if (isBudgetError(error)) tripped = true;
            throw error;
          }
        },
      };
      const s6Input: S6Input = {
        nodes: s5Nodes as S6Node[],
        courseName: input.name,
        ...(signals?.examsText === undefined ? {} : { examsText: signals.examsText }),
        ...(signals?.scopeText === undefined ? {} : { scopeText: signals.scopeText }),
        ...(signals?.homeworkText === undefined ? {} : { homeworkText: signals.homeworkText }),
        ...(signals?.examId === undefined ? {} : { examId: signals.examId }),
        ...(signals?.examYear === undefined ? {} : { examYear: signals.examYear }),
      };
      const s6 = await alignSignals(s6Input, breaker, job, { concurrency: 1 });
      llmCalls = underlyingCalls;
      if (tripped) {
        budgetExceeded = true;
        addWarnings([
          'S7: TOKEN_BUDGET_EXCEEDED，停止后续模型调用，跳过 S6 信号并用大纲兜底发布',
        ]);
      } else {
        exams = s6.exams;
        scope = s6.scope;
        homework = s6.homework;
        signalSummary = s6.signalSummary;
        addWarnings(s6.warnings);
      }
    }
  }

  const scopeConfirmed = signals?.scopeConfirmed ?? scope.length > 0;
  const assembled = assembleCourseGraph({
    courseId: input.courseId,
    name: input.name,
    license: input.license,
    docs: input.docs,
    chapters: input.chapters,
    nodes: s5Nodes,
    edges,
    exams,
    scope,
    homework,
    signalSummary,
    referenceYear: input.referenceYear,
    scopeConfirmed,
    ...(adjustments.length === 0 ? {} : { confidenceAdjustments: adjustments }),
    ...(mergeGroups.length === 0 ? {} : { mergeGroups }),
    ...(input.practice === undefined ? {} : { practice: input.practice }),
    pipeline: input.pipeline,
    warnings,
  });
  return {
    status: 'published',
    published: true,
    graph: assembled.graph,
    pipeline: assembled.pipeline,
    warnings: assembled.warnings,
    pendingNodes,
    weightSum: assembled.weightSum,
    stats: {
      inputNodeCount,
      publishedNodeCount: assembled.graph.nodes.length,
      llmCalls,
      budgetExceeded,
    },
  };
}
