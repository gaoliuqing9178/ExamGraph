/**
 * 预置课程金标校验与节点/边匹配。
 *
 * 供 TRACK-02、GATE-01、AGENT-03/04/06 复用：
 * - validatePreset：schema + 图级约束（权重和、DAG、证据页、题库覆盖）
 * - scoreGraph：节点与 hard/soft 边的 P/R/F1（按 id 优先、标题兜底匹配）
 */
import {
  CourseGraphSchema,
  QuizItemValidatedSchema,
  type CourseGraph,
  type KnowledgeEdge,
  type QuizItemValidated,
} from '@examgraph/schema';

export interface PresetStats {
  docs: number;
  chapters: number;
  nodes: number;
  edges: number;
  exams: number;
  quizItems: number;
}

export interface PresetValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  stats: PresetStats;
  graph?: CourseGraph;
  quiz?: QuizItemValidated[];
}

export interface GraphMetric {
  tp: number;
  fp: number;
  fn: number;
  precision: number;
  recall: number;
  f1: number;
}

export interface GraphScore {
  nodes: GraphMetric;
  hard: GraphMetric;
  soft: GraphMetric;
  allEdges: GraphMetric;
}

const EMPTY_STATS: PresetStats = {
  docs: 0,
  chapters: 0,
  nodes: 0,
  edges: 0,
  exams: 0,
  quizItems: 0,
};

function formatIssues(prefix: string, issues: Array<{ path: PropertyKey[]; message: string }>): string[] {
  return issues.map((issue) => `${prefix}${issue.path.map(String).join('.')}: ${issue.message}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validatePreset(input: { graph: unknown; quiz: unknown }): PresetValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const graphResult = CourseGraphSchema.safeParse(input.graph);
  if (!graphResult.success) {
    errors.push(...formatIssues('graph.', graphResult.error.issues));
  }

  const quizItems: QuizItemValidated[] = [];
  if (!Array.isArray(input.quiz)) {
    errors.push('quiz: 必须是数组');
  } else {
    input.quiz.forEach((item, index) => {
      const result = QuizItemValidatedSchema.safeParse(item);
      if (result.success) {
        quizItems.push(result.data);
      } else {
        errors.push(...formatIssues(`quiz[${index}].`, result.error.issues));
      }
    });
  }

  if (!graphResult.success) {
    return {
      ok: false,
      errors,
      warnings,
      stats: { ...EMPTY_STATS, quizItems: quizItems.length },
    };
  }

  const graph = graphResult.data;
  const stats: PresetStats = {
    docs: graph.docs.length,
    chapters: graph.chapters.length,
    nodes: graph.nodes.length,
    edges: graph.edges.length,
    exams: graph.exams.length,
    quizItems: quizItems.length,
  };

  if (graph.docs.length < 2) {
    warnings.push('docs: 主金标预期同时包含 PPTX 与 PDF；当前少于 2 份');
  }
  if (graph.license.trim() === '') {
    warnings.push('license: 许可字段为空');
  }

  // 唯一性与引用完整性
  const docIds = new Set<string>();
  for (const doc of graph.docs) {
    if (docIds.has(doc.docId)) errors.push(`docs: 重复 docId ${doc.docId}`);
    docIds.add(doc.docId);
  }

  const chapterIds = new Set<string>();
  for (const chapter of graph.chapters) {
    if (chapterIds.has(chapter.id)) errors.push(`chapters: 重复 id ${chapter.id}`);
    chapterIds.add(chapter.id);
  }

  const nodeById = new Map<string, CourseGraph['nodes'][number]>();
  for (const node of graph.nodes) {
    if (nodeById.has(node.id)) errors.push(`nodes: 重复 id ${node.id}`);
    nodeById.set(node.id, node);
    if (!chapterIds.has(node.chapterId)) {
      errors.push(`nodes.${node.id}: 未知 chapterId ${node.chapterId}`);
    }
  }

  const edgeIds = new Set<string>();
  for (const edge of graph.edges) {
    if (edgeIds.has(edge.id)) errors.push(`edges: 重复 id ${edge.id}`);
    edgeIds.add(edge.id);
    if (!nodeById.has(edge.source)) errors.push(`edges.${edge.id}: 未知 source ${edge.source}`);
    if (!nodeById.has(edge.target)) errors.push(`edges.${edge.id}: 未知 target ${edge.target}`);
    if (edge.source === edge.target) errors.push(`edges.${edge.id}: 自环`);
  }

  const examIds = new Set<string>();
  for (const exam of graph.exams) {
    if (examIds.has(exam.id)) errors.push(`exams: 重复 id ${exam.id}`);
    examIds.add(exam.id);
    const shareSum = exam.allocations.reduce((sum, allocation) => sum + allocation.share, 0);
    if (shareSum > 1 + 1e-9) {
      errors.push(`exams.${exam.id}: allocations share 之和 ${shareSum} 超过 1`);
    }
    for (const allocation of exam.allocations) {
      if (!nodeById.has(allocation.nodeId)) {
        errors.push(`exams.${exam.id}: 未知 nodeId ${allocation.nodeId}`);
      }
    }
  }

  // 图级权重与页/证据范围
  const weightSum = graph.nodes.reduce((sum, node) => sum + node.weight.value, 0);
  if (Math.abs(weightSum - 100) > 1e-6) {
    errors.push(`nodes: weight.value 之和为 ${weightSum}，应为 100`);
  }

  const pageLimit = new Map(graph.docs.map((doc) => [doc.docId, doc.pages]));
  for (const node of graph.nodes) {
    const limit = pageLimit.get(node.pageSpan.docId);
    if (limit === undefined) {
      errors.push(`nodes.${node.id}: pageSpan 未知 docId ${node.pageSpan.docId}`);
    } else if (node.pageSpan.from > limit || node.pageSpan.to > limit) {
      errors.push(`nodes.${node.id}: pageSpan 超出文档页数 ${limit}`);
    }
    if (node.evidence.length === 0) {
      errors.push(`nodes.${node.id}: evidence 不能为空`);
    }
    for (const evidence of node.evidence) {
      const evidenceLimit = pageLimit.get(evidence.docId);
      if (evidenceLimit === undefined) {
        errors.push(`nodes.${node.id}: evidence 未知 docId ${evidence.docId}`);
      } else if (evidence.page > evidenceLimit) {
        errors.push(`nodes.${node.id}: evidence 页 ${evidence.page} 超出文档页数 ${evidenceLimit}`);
      }
      if (evidence.blocks.length === 0) {
        warnings.push(`nodes.${node.id}: evidence p${evidence.page} 只有页级证据`);
      }
    }
  }

  // hard ∪ soft 必须是 DAG
  const adjacency = new Map<string, string[]>();
  for (const node of graph.nodes) adjacency.set(node.id, []);
  for (const edge of graph.edges) {
    if (edge.type === 'related') continue;
    if (nodeById.has(edge.source) && nodeById.has(edge.target)) {
      adjacency.get(edge.source)!.push(edge.target);
    }
  }
  const color = new Map<string, 'visiting' | 'done'>();
  const stack: string[] = [];
  const cycle = (id: string): string[] | undefined => {
    const state = color.get(id);
    if (state === 'done') return undefined;
    if (state === 'visiting') {
      const at = stack.indexOf(id);
      return [...stack.slice(at), id];
    }
    color.set(id, 'visiting');
    stack.push(id);
    for (const next of adjacency.get(id) ?? []) {
      const found = cycle(next);
      if (found !== undefined) return found;
    }
    stack.pop();
    color.set(id, 'done');
    return undefined;
  };
  for (const node of graph.nodes) {
    const found = cycle(node.id);
    if (found !== undefined) {
      errors.push(`edges: hard/soft cycle ${found.join(' -> ')}`);
      break;
    }
  }

  // 题库引用、覆盖与题型
  const quizIds = new Set<string>();
  const qtypes = new Set<string>();
  const coveredNodes = new Set<string>();
  for (const item of quizItems) {
    if (quizIds.has(item.id)) errors.push(`quiz: 重复 id ${item.id}`);
    quizIds.add(item.id);
    qtypes.add(item.qtype);
    coveredNodes.add(item.nodeId);
    if (item.courseId !== graph.courseId) {
      errors.push(`quiz.${item.id}: courseId ${item.courseId} 与图谱 ${graph.courseId} 不一致`);
    }
    const node = nodeById.get(item.nodeId);
    if (node === undefined) {
      errors.push(`quiz.${item.id}: 未知 nodeId ${item.nodeId}`);
    } else if (item.chapterId !== node.chapterId) {
      errors.push(`quiz.${item.id}: chapterId ${item.chapterId} 与节点 ${node.chapterId} 不一致`);
    }
  }
  for (const node of graph.nodes) {
    if (!coveredNodes.has(node.id)) errors.push(`quiz: 节点 ${node.id} 没有题目覆盖`);
  }
  for (const qtype of ['single_choice', 'true_false', 'numeric_fill']) {
    if (!qtypes.has(qtype)) errors.push(`quiz: 缺少题型 qtype=${qtype}`);
  }

  // 信号摘要一致性
  if (graph.signalSummary.examCount !== graph.exams.length) {
    errors.push(
      `signalSummary.examCount=${graph.signalSummary.examCount} 与 exams.length=${graph.exams.length} 不一致`,
    );
  }
  if (graph.signalSummary.hasScope !== graph.scope.length > 0) {
    errors.push('signalSummary.hasScope 与 scope 不一致');
  }
  if (graph.signalSummary.hasHomework !== graph.homework.length > 0) {
    errors.push('signalSummary.hasHomework 与 homework 不一致');
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats,
    graph,
    quiz: quizItems,
  };
}

function normalizeTitle(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function metric(tp: number, fp: number, fn: number): GraphMetric {
  const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 0 : tp / (tp + fn);
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  return { tp, fp, fn, precision, recall, f1 };
}

function matchNodes(predicted: CourseGraph, gold: CourseGraph): {
  predToGold: Map<string, string>;
  goldToPred: Map<string, string>;
} {
  const predToGold = new Map<string, string>();
  const goldToPred = new Map<string, string>();
  const goldById = new Map(gold.nodes.map((node) => [node.id, node]));

  for (const node of predicted.nodes) {
    const exact = goldById.get(node.id);
    if (exact !== undefined && !goldToPred.has(exact.id)) {
      predToGold.set(node.id, exact.id);
      goldToPred.set(exact.id, node.id);
    }
  }

  const goldByTitle = new Map<string, CourseGraph['nodes'][number]>();
  for (const node of gold.nodes) {
    if (!goldToPred.has(node.id)) goldByTitle.set(normalizeTitle(node.title), node);
  }
  for (const node of predicted.nodes) {
    if (predToGold.has(node.id)) continue;
    const candidate = goldByTitle.get(normalizeTitle(node.title));
    if (candidate !== undefined && !goldToPred.has(candidate.id)) {
      predToGold.set(node.id, candidate.id);
      goldToPred.set(candidate.id, node.id);
    }
  }

  return { predToGold, goldToPred };
}

function edgeKey(edge: Pick<KnowledgeEdge, 'source' | 'target' | 'type'>): string {
  return `${edge.source}->${edge.target}:${edge.type}`;
}

function scoreEdges(
  predicted: CourseGraph,
  gold: CourseGraph,
  predToGold: Map<string, string>,
  types: Set<string>,
): GraphMetric {
  const goldEdges = new Set(
    gold.edges.filter((edge) => types.has(edge.type)).map((edge) => edgeKey(edge)),
  );
  const matched = new Set<string>();
  let tp = 0;
  let fp = 0;

  for (const edge of predicted.edges) {
    if (!types.has(edge.type)) continue;
    const source = predToGold.get(edge.source);
    const target = predToGold.get(edge.target);
    if (source === undefined || target === undefined) {
      fp += 1;
      continue;
    }
    const key = `${source}->${target}:${edge.type}`;
    if (goldEdges.has(key) && !matched.has(key)) {
      matched.add(key);
      tp += 1;
    } else {
      fp += 1;
    }
  }

  const fn = goldEdges.size - matched.size;
  return metric(tp, fp, fn);
}

export function scoreGraph(predicted: CourseGraph, gold: CourseGraph): GraphScore {
  const { predToGold } = matchNodes(predicted, gold);
  const nodeTp = predToGold.size;
  const nodeFp = predicted.nodes.length - nodeTp;
  const nodeFn = gold.nodes.length - nodeTp;

  const hard = scoreEdges(predicted, gold, predToGold, new Set(['hard']));
  const soft = scoreEdges(predicted, gold, predToGold, new Set(['soft']));
  const allEdges = scoreEdges(predicted, gold, predToGold, new Set(['hard', 'soft']));

  return {
    nodes: metric(nodeTp, nodeFp, nodeFn),
    hard,
    soft,
    allEdges,
  };
}

export function isPresetInput(value: unknown): value is { graph: unknown; quiz: unknown } {
  return isRecord(value) && 'graph' in value && 'quiz' in value;
}
