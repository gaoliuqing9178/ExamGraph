import type { CourseGraph, KnowledgeEdge, KnowledgeNode, UserEdits } from '@examgraph/schema';
import { describe, expect, it } from 'vitest';

import { ApiError } from '../api/errors.js';
import {
  buildAddEdgeDraft,
  buildEdgeEditDraft,
  extractCycleFromError,
  formatCycleToast,
  formatEvidencePages,
  nextToggleType,
  resolveEffectiveEdges,
  stableEditsHash,
} from './edge-edits.js';

function node(id: string, title = id): KnowledgeNode {
  return {
    id,
    chapterId: 'ch1',
    title,
    summary: '',
    nodeType: 'concept',
    difficulty: 1,
    pageSpan: { docId: 'd1', from: 1, to: 1 },
    minutes: 15,
    weight: {
      value: 25,
      confidence: 0.8,
      shares: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 },
    },
    evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
    terms: [],
  };
}

function edge(
  id: string,
  source: string,
  target: string,
  type: KnowledgeEdge['type'] = 'hard',
  evidence: KnowledgeEdge['evidence'] = [{ docId: 'd1', page: 3, blocks: ['b1'] }],
): KnowledgeEdge {
  return {
    id,
    source,
    target,
    type,
    confidence: 0.4,
    why: '前置概念依赖',
    evidence,
    origin: 'llm',
  };
}

function emptyEdits(): UserEdits {
  return {
    edges: {},
    addedEdges: [],
    nodes: {},
    forcedInclude: [],
    diagramOverride: {},
  };
}

function makeGraph(): CourseGraph {
  return {
    schemaVersion: 2,
    courseId: 'c_1',
    name: '测试课程',
    license: 'personal',
    docs: [{ docId: 'd1', name: 'a.pptx', kind: 'pptx', pages: 5, sha256: 'abc', layoutMismatch: false }],
    chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
    nodes: [node('A', '节点A'), node('B', '节点B'), node('C', '节点C')],
    edges: [edge('e_ab', 'A', 'B', 'hard'), edge('e_bc', 'B', 'C', 'soft')],
    exams: [],
    scope: [],
    homework: [],
    signalSummary: { examCount: 0, hasScope: false, hasHomework: false, overallConfidence: 'low' },
  };
}

describe('edge-edits helpers', () => {
  it('formatCycleToast 始终保留完整环路径 A→B→C→A', () => {
    expect(formatCycleToast(['A', 'B', 'C', 'A'])).toContain('A→B→C→A');
    const labeled = formatCycleToast(['A', 'B', 'C', 'A'], (id) => `节点${id}`);
    expect(labeled).toContain('A→B→C→A');
    expect(labeled).toContain('节点A→节点B→节点C→节点A');
  });

  it('extractCycleFromError 只提取 details.reason=cycle 的闭合环', () => {
    const cycleErr = new ApiError('cycle', {
      status: 400,
      url: '/plan/dry-run',
      details: { reason: 'cycle', cycle: ['A', 'B', 'C', 'A'] },
    });
    expect(extractCycleFromError(cycleErr)).toEqual(['A', 'B', 'C', 'A']);

    const otherErr = new ApiError('bad', {
      status: 400,
      url: '/plan/dry-run',
      details: { reason: 'other', cycle: ['A', 'B', 'A'] },
    });
    expect(extractCycleFromError(otherErr)).toBeNull();
    expect(extractCycleFromError(new Error('nope'))).toBeNull();
  });

  it('四种已有边操作生成合法 edits 且不修改原始输入', () => {
    const graph = makeGraph();
    const base = emptyEdits();
    const ab = resolveEffectiveEdges(graph, base)[0]!;

    const confirmDraft = buildEdgeEditDraft(base, ab, { action: 'confirm' });
    expect(confirmDraft.useFullStateForDryRun).toBe(false);
    expect(confirmDraft.nextEdits.edges['e_ab']).toEqual({ action: 'confirm' });
    expect(base.edges).toEqual({});

    const typeDraft = buildEdgeEditDraft(base, ab, { action: 'setType', type: 'soft' });
    expect(typeDraft.nextEdits.edges['e_ab']).toEqual({ action: 'setType', type: 'soft' });

    const reverseDraft = buildEdgeEditDraft(base, ab, { action: 'reverse' });
    expect(reverseDraft.nextEdits.edges['e_ab']).toEqual({ action: 'reverse' });

    const deleteDraft = buildEdgeEditDraft(base, ab, { action: 'delete' });
    expect(deleteDraft.nextEdits.edges['e_ab']).toEqual({ action: 'delete' });

    const applied = resolveEffectiveEdges(graph, deleteDraft.nextEdits);
    expect(applied.map((item) => item.id)).toEqual(['e_bc']);
  });

  it('新增边与对 addedEdges 的切型/反向/删除均正确作用并标记删除走全量 state dry-run', () => {
    const graph = makeGraph();
    const base = emptyEdits();
    const addedDraft = buildAddEdgeDraft(base, {
      id: 'ue_ac',
      source: 'A',
      target: 'C',
      type: 'hard',
      why: '手动补充先修',
    });
    expect(addedDraft.nextEdits.addedEdges).toHaveLength(1);
    const addedEdge = resolveEffectiveEdges(graph, addedDraft.nextEdits).find(
      (item) => item.id === 'ue_ac',
    )!;
    expect(addedEdge).toBeDefined();

    const revDraft = buildEdgeEditDraft(addedDraft.nextEdits, addedEdge, { action: 'reverse' });
    expect(revDraft.nextEdits.addedEdges[0]).toMatchObject({
      id: 'ue_ac',
      source: 'C',
      target: 'A',
    });

    const delDraft = buildEdgeEditDraft(revDraft.nextEdits, addedEdge, { action: 'delete' });
    expect(delDraft.useFullStateForDryRun).toBe(true);
    expect(delDraft.nextEdits.addedEdges).toEqual([]);
  });

  it('stableEditsHash 对对象键顺序与 forcedInclude 顺序不敏感，对内容变化敏感', () => {
    const a: UserEdits = {
      edges: { e1: { action: 'confirm' }, e2: { action: 'delete' } },
      addedEdges: [],
      nodes: {},
      forcedInclude: ['n2', 'n1'],
      diagramOverride: { x: 'force_on', y: 'force_off' },
    };
    const b: UserEdits = {
      edges: { e2: { action: 'delete' }, e1: { action: 'confirm' } },
      addedEdges: [],
      nodes: {},
      forcedInclude: ['n1', 'n2'],
      diagramOverride: { y: 'force_off', x: 'force_on' },
    };
    const c: UserEdits = {
      ...b,
      edges: { e1: { action: 'reverse' }, e2: { action: 'delete' } },
    };
    expect(stableEditsHash(a)).toBe(stableEditsHash(b));
    expect(stableEditsHash(a)).not.toBe(stableEditsHash(c));
  });

  it('formatEvidencePages 与 nextToggleType 处理去重排序与三类边', () => {
    expect(
      formatEvidencePages(
        edge('e1', 'A', 'B', 'hard', [
          { docId: 'd1', page: 5, blocks: ['b1'] },
          { docId: 'd1', page: 2, blocks: ['b2'] },
          { docId: 'd1', page: 5, blocks: ['b3'] },
        ]),
      ),
    ).toBe('第 2、5 页');
    expect(formatEvidencePages(edge('e2', 'A', 'B', 'hard', []))).toBe('无页码依据');
    expect(nextToggleType('hard')).toBe('soft');
    expect(nextToggleType('soft')).toBe('hard');
    expect(nextToggleType('related')).toBe('hard');
  });
});
