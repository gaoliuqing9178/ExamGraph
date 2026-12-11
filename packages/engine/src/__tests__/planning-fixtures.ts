import type { CourseGraph, KnowledgeEdge, KnowledgeNode, PlanParams } from '@examgraph/schema';

import { buildEffectiveGraph } from '../effective-graph.js';
import type { SelectInput } from '../greedy.js';

export function node(id: string, minutes = 30, weight = 10): KnowledgeNode {
  return {
    id,
    chapterId: 'ch',
    title: id,
    summary: '',
    nodeType: 'concept',
    difficulty: 3,
    pageSpan: { docId: 'doc', from: 1, to: 1 },
    minutes,
    weight: {
      value: weight,
      confidence: 0.8,
      shares: { scope: 0, exam: 0, homework: 0, outline: 1 },
    },
    evidence: [{ docId: 'doc', page: 1, blocks: ['b'] }],
    terms: [],
  };
}

export function edge(source: string, target: string): KnowledgeEdge {
  return {
    id: `${source}->${target}`,
    source,
    target,
    type: 'hard',
    confidence: 1,
    why: 'prerequisite',
    evidence: [],
    origin: 'rule',
  };
}

export function course(nodes: KnowledgeNode[], edges: KnowledgeEdge[] = []): CourseGraph {
  return {
    schemaVersion: 2,
    courseId: 'c',
    name: 'fixture',
    license: 'MIT',
    docs: [],
    chapters: [{ id: 'ch', title: 'chapter', order: 0 }],
    nodes,
    edges,
    exams: [],
    scope: [],
    homework: [],
    signalSummary: { examCount: 0, hasScope: false, hasHomework: false, overallConfidence: 'low' },
  };
}

export const params: PlanParams = {
  target: 80,
  pPost: 0.85,
  pFloor: 0.15,
  margin: 0,
  softMode: 'discount',
  softDiscount: 0.15,
  bufferRatio: 0,
  minChunk: 15,
  splitThreshold: 60,
  stabilityBoost: 1.15,
  swapRounds: 50,
  confusionThreshold: 0.62,
  diagramBudget: 24,
};

export function selectionInput(
  nodes: KnowledgeNode[],
  edges: KnowledgeEdge[] = [],
  budget = 180,
): SelectInput {
  return {
    graph: buildEffectiveGraph(
      course(nodes, edges),
      {
        edges: {},
        addedEdges: [],
        nodes: {},
        forcedInclude: [],
        diagramOverride: {},
      },
      { softMode: params.softMode },
    ),
    nodeStates: {},
    done: [],
    params,
    budgetRemaining: budget,
  };
}
