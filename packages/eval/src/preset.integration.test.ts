import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { validatePreset } from './preset.js';

const ROOT = path.resolve(import.meta.dirname, '../../..');

function readJson(relativePath: string): unknown {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relativePath), 'utf8')) as unknown;
}

describe('finalized presets', () => {
  it('主金标 graph + quiz 通过 validatePreset', () => {
    const result = validatePreset({
      graph: readJson('data/presets/tcpip-routing-2026/graph.json'),
      quiz: readJson('data/presets/tcpip-routing-2026/quiz.json'),
    });
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.stats).toMatchObject({
      docs: 2,
      chapters: 8,
      nodes: 50,
      edges: 59,
      exams: 50,
      quizItems: 50,
    });
  });

  it('备份小课 graph + quiz 通过 validatePreset', () => {
    const result = validatePreset({
      graph: readJson('data/presets/public-health-surveillance/graph.json'),
      quiz: readJson('data/presets/public-health-surveillance/quiz.json'),
    });
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.stats).toMatchObject({ nodes: 12, edges: 12, quizItems: 12 });
  });

  it('公开模拟题与映射评测样本为 50 道不同题且与图谱 gold 分摊一致', () => {
    const graph = readJson('data/presets/tcpip-routing-2026/graph.json') as {
      nodes: { id: string }[];
      exams: {
        id: string;
        text: string;
        allocations: { nodeId: string; share: number; confidence: number }[];
      }[];
    };
    const manifest = readJson(
      'data/presets/tcpip-routing-2026/annotation/track02-mapping-eval.json',
    ) as {
      questionCount: number;
      distinctQuestionCount: number;
      questions: {
        id: string;
        text: string;
        gold: { nodeId: string; share: number; confidence: number }[];
      }[];
    };
    const nodeIds = new Set(graph.nodes.map((node) => node.id));
    expect(graph.exams).toHaveLength(50);
    expect(new Set(graph.exams.map((exam) => exam.id)).size).toBe(50);
    expect(new Set(graph.exams.map((exam) => exam.text)).size).toBe(50);
    expect(manifest.questionCount).toBe(50);
    expect(manifest.distinctQuestionCount).toBe(50);
    expect(new Set(manifest.questions.map((question) => question.id)).size).toBe(50);
    for (const exam of graph.exams) {
      expect(exam.allocations.length).toBeGreaterThan(0);
      const total = exam.allocations.reduce((sum, allocation) => sum + allocation.share, 0);
      expect(Math.abs(total - 1)).toBeLessThan(1e-9);
      for (const allocation of exam.allocations) expect(nodeIds.has(allocation.nodeId)).toBe(true);
    }
    for (const question of manifest.questions) {
      const exam = graph.exams.find((candidate) => candidate.id === question.id);
      expect(exam).toBeDefined();
      expect(question.text).toBe(exam!.text);
      expect(question.gold).toEqual(exam!.allocations);
    }
  });

  it('Round 2 二值 κ ≥ 0.70 且唯一分歧已仲裁', () => {
    const kappa = readJson('data/fixtures/annotation/track02-round2-kappa.json') as {
      pass: boolean;
      summary: { n: number; kappa: number; disagreements: number };
      arbitration: { pairId: string; final: string };
    };
    expect(kappa.pass).toBe(true);
    expect(kappa.summary.n).toBe(40);
    expect(kappa.summary.kappa).toBeGreaterThanOrEqual(0.7);
    expect(kappa.summary.disagreements).toBe(1);
    expect(kappa.arbitration).toMatchObject({ pairId: 'r2-34', final: 'soft' });
  });

  it('Round 3 二值 κ ≥ 0.70（排除受限对后仍达标），且 2 处分歧按 soft 仲裁', () => {
    const kappa = readJson('data/fixtures/annotation/track02-round3-kappa.json') as {
      round: number;
      pass: boolean;
      summary: { n: number; kappa: number; disagreements: number };
      independence: { exposedPairIds: string[]; clean: { n: number; kappa: number } };
      arbitration: { entries: { pairId: string; final: string; strength: string }[] };
    };
    expect(kappa.round).toBe(3);
    expect(kappa.pass).toBe(true);
    expect(kappa.summary.n).toBe(40);
    expect(kappa.summary.kappa).toBeGreaterThanOrEqual(0.7);
    expect(kappa.summary.disagreements).toBe(2);
    expect(kappa.independence.exposedPairIds).toHaveLength(7);
    expect(kappa.independence.clean.n).toBe(33);
    expect(kappa.independence.clean.kappa).toBeGreaterThanOrEqual(0.7);
    const disputed = kappa.arbitration.entries.filter(
      (entry) => entry.pairId === 'r3-13' || entry.pairId === 'r3-15',
    );
    expect(disputed).toHaveLength(2);
    for (const entry of disputed) {
      expect(entry).toMatchObject({ final: 'prerequisite', strength: 'soft' });
    }
  });

  it('金标每条 hard/soft 边都能追溯到双人标注或仲裁记录', () => {
    interface KappaPair {
      pairId: string;
      prereqTitle: string;
      targetTitle: string;
      label: string;
      aLabel: string;
    }
    interface GraphEdge {
      source: string;
      target: string;
      type: string;
    }
    interface ArbitrationEntry {
      pairId?: string;
      prereqNodeId?: string;
      targetNodeId?: string;
      final: string;
      strength?: string;
    }

    const graph = readJson('data/presets/tcpip-routing-2026/graph.json') as {
      nodes: { id: string; title: string }[];
      edges: GraphEdge[];
    };
    const titleById = new Map(graph.nodes.map((node) => [node.id, node.title]));
    const titleOf = (id: string): string => {
      const title = titleById.get(id);
      if (title === undefined) throw new Error(`未知节点：${id}`);
      return title;
    };
    const keyOf = (prereq: string, target: string): string => `${prereq}->${target}`;
    const edgeKeyOf = (edge: GraphEdge): string =>
      keyOf(titleOf(edge.source), titleOf(edge.target));

    const round1 = readJson('data/fixtures/annotation/track02-kappa.json') as { pairs: KappaPair[] };
    const round1ByKey = new Map(
      round1.pairs.map((pair) => [keyOf(pair.prereqTitle, pair.targetTitle), pair]),
    );
    const arb1 = readJson('data/fixtures/annotation/track02-round1-arbitration.json') as {
      entries: ArbitrationEntry[];
    };
    const arb1ByKey = new Map(
      arb1.entries.map((entry) => [
        keyOf(titleOf(entry.prereqNodeId ?? ''), titleOf(entry.targetNodeId ?? '')),
        entry,
      ]),
    );
    const round3 = readJson('data/fixtures/annotation/track02-round3-kappa.json') as {
      pairs: KappaPair[];
      arbitration: { entries: ArbitrationEntry[] };
    };
    const round3PairByKey = new Map(
      round3.pairs.map((pair) => [keyOf(pair.prereqTitle, pair.targetTitle), pair]),
    );
    const arb3ByPairId = new Map(
      round3.arbitration.entries.map((entry) => [entry.pairId ?? '', entry]),
    );

    const untraced: string[] = [];
    for (const edge of graph.edges) {
      if (edge.type !== 'hard' && edge.type !== 'soft') continue;
      const key = edgeKeyOf(edge);
      const a1 = arb1ByKey.get(key);
      if (a1 !== undefined) {
        expect({ key, type: edge.type }).toEqual({ key, type: a1.final });
        continue;
      }
      const r1 = round1ByKey.get(key);
      if (r1 !== undefined && r1.aLabel === r1.label) {
        expect({ key, type: edge.type }).toEqual({ key, type: r1.aLabel });
        continue;
      }
      const r3 = round3PairByKey.get(key);
      if (r3 !== undefined) {
        const a3 = arb3ByPairId.get(r3.pairId);
        if (a3 !== undefined) {
          expect({ key, type: edge.type }).toEqual({ key, type: a3.strength });
          continue;
        }
        if (r3.aLabel === 'prerequisite' && r3.label === 'prerequisite') {
          untraced.push(key);
          continue;
        }
      }
      untraced.push(key);
    }

    // 仲裁判为删除的边不得出现在图谱里
    const edgeKeys = new Set(graph.edges.map(edgeKeyOf));
    const resurrected = arb1.entries
      .filter((entry) => entry.final === 'drop')
      .map((entry) => keyOf(titleOf(entry.prereqNodeId ?? ''), titleOf(entry.targetNodeId ?? '')))
      .filter((key) => edgeKeys.has(key));

    expect(untraced).toEqual([]);
    expect(resurrected).toEqual([]);
  });
});
