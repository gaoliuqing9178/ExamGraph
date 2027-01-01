/**
 * ENGINE-02 —— 闭包比率贪心 + 1-swap（§4.4、§4.2、§4.10）。
 *
 * 口径（2026-12-11 负责人确认，见 docs/handoff.md §十一）：
 * - 未掌握 ⇔ 不在 Done 且 p_v < p′；缺状态的节点按 pFloor；
 * - pPost ≤ pFloor 时入口拒绝：告警并不排任何新增任务；
 * - discount 模式下，u 存在不在 S ∪ H 中、且未掌握的软先修时，增量得分乘 (1 − softDiscount)；
 * - 1-swap 目标：S \ Done 上经软先修折扣后的 ΔE 之和；Done、强制与保底阶段加入的节点不可换出。
 */
import type { CourseGraph, KnowledgeEdge, KnowledgeNode, PlanParams } from '@examgraph/schema';
import { describe, expect, it } from 'vitest';

import { buildEffectiveGraph, type EffectiveGraph } from '../effective-graph.js';
import { selectNodes, selectionGain, type SelectInput, type SelectResult } from '../greedy.js';

// ---------- 构造工具 ----------

interface NodeSpec {
  id: string;
  minutes: number;
  weight: number;
  difficulty?: 1 | 2 | 3 | 4 | 5;
  confidence?: number;
}

function makeNode(spec: NodeSpec): KnowledgeNode {
  return {
    id: spec.id,
    chapterId: 'ch1',
    title: spec.id,
    summary: '',
    nodeType: 'concept',
    difficulty: spec.difficulty ?? 3,
    pageSpan: { docId: 'd1', from: 1, to: 1 },
    minutes: spec.minutes,
    weight: {
      value: spec.weight,
      confidence: spec.confidence ?? 0.8,
      shares: { scope: 0, exam: 0, homework: 0, outline: 1 },
    },
    evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
    terms: [],
  };
}

function makeEdge(
  source: string,
  target: string,
  type: KnowledgeEdge['type'] = 'hard',
  confidence = 0.9,
): KnowledgeEdge {
  return {
    id: `${source}->${target}`,
    source,
    target,
    type,
    confidence,
    why: '',
    evidence: [],
    origin: 'llm',
  };
}

function makeGraph(nodes: readonly NodeSpec[], edges: readonly KnowledgeEdge[]): CourseGraph {
  return {
    schemaVersion: 2,
    courseId: 'c1',
    name: '测试',
    license: 'MIT',
    docs: [],
    chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
    nodes: nodes.map(makeNode),
    edges: [...edges],
    exams: [],
    scope: [],
    homework: [],
    signalSummary: { examCount: 0, hasScope: false, hasHomework: false, overallConfidence: 'low' },
  };
}

const NO_EDITS = { edges: {}, addedEdges: [], nodes: {}, forcedInclude: [], diagramOverride: {} };

function effective(
  nodes: readonly NodeSpec[],
  edges: readonly KnowledgeEdge[],
  softMode: PlanParams['softMode'] = 'discount',
): EffectiveGraph {
  return buildEffectiveGraph(makeGraph(nodes, edges), NO_EDITS, { softMode });
}

type Params = SelectInput['params'];

function params(overrides: Partial<Params> = {}): Params {
  return {
    target: 80,
    pPost: 0.85,
    pFloor: 0.15,
    margin: 0,
    softMode: 'discount',
    softDiscount: 0.15,
    stabilityBoost: 1.15,
    swapRounds: 50,
    ...overrides,
  };
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- 独立的不变量核对（不复用实现内部函数） ----------

function pOf(input: SelectInput, id: string): number {
  return input.nodeStates[id]?.p ?? input.params.pFloor;
}

function isUnmastered(input: SelectInput, id: string): boolean {
  return !input.done.includes(id) && pOf(input, id) < input.params.pPost;
}

function cEff(input: SelectInput, id: string): number {
  const node = input.graph.nodes.find((n) => n.id === id);
  if (node === undefined) return 0;
  const { pPost, pFloor } = input.params;
  const ratio = Math.min(1, Math.max(0, (pPost - pOf(input, id)) / (pPost - pFloor)));
  return node.minutes * ratio;
}

function closureViolations(input: SelectInput, result: SelectResult): number {
  const selected = new Set(result.selected);
  let violations = 0;
  for (const edge of input.graph.constraintEdges) {
    if (selected.has(edge.target) && isUnmastered(input, edge.source) && !selected.has(edge.source)) {
      violations += 1;
    }
  }
  return violations;
}

function newCost(input: SelectInput, result: SelectResult): number {
  return result.added.reduce((sum, id) => sum + cEff(input, id), 0);
}

// ---------- 随机实例 ----------

function randomInstance(rand: () => number): SelectInput {
  const n = 5 + Math.floor(rand() * 36);
  const order = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j] ?? 0, order[i] ?? 0];
  }
  const ids = order.map((k) => `n${String(k).padStart(3, '0')}`);
  const nodes: NodeSpec[] = ids.map((id) => ({
    id,
    minutes: 15 + Math.floor(rand() * 76),
    weight: Math.round(rand() * 2000) / 100,
    difficulty: (1 + Math.floor(rand() * 5)) as 1 | 2 | 3 | 4 | 5,
    confidence: rand(),
  }));
  const density = [0.05, 0.12, 0.25][Math.floor(rand() * 3)] ?? 0.1;
  const edges: KnowledgeEdge[] = [];
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      if (rand() >= density) continue;
      const r = rand();
      const type: KnowledgeEdge['type'] = r < 0.6 ? 'hard' : r < 0.9 ? 'soft' : 'related';
      edges.push(makeEdge(ids[i] ?? '', ids[j] ?? '', type, 0.3 + rand() * 0.7));
    }
  }
  const target = ([60, 80, 90] as const)[Math.floor(rand() * 3)] ?? 80;
  const pPost = target === 60 ? 0.7 : target === 80 ? 0.85 : 0.92;
  const softMode: Params['softMode'] = rand() < 0.5 ? 'discount' : 'promote';
  const nodeStates: Record<string, { p: number }> = {};
  for (const id of ids) {
    const r = rand();
    if (r < 0.1) continue; // 缺状态
    nodeStates[id] = { p: r < 0.25 ? 0.15 : Math.round(rand() * 100) / 100 };
  }
  const pick = (k: number): string[] =>
    ids.filter(() => rand() < k / n).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const graph = effective(nodes, edges, softMode);
  // Done 代表正常按序完成的集合：对约束先修向下闭合，避免输入本身已违背 I1
  const doneSet = new Set(pick(n * 0.06));
  let expanded = true;
  while (expanded) {
    expanded = false;
    for (const edge of graph.constraintEdges) {
      if (doneSet.has(edge.target) && !doneSet.has(edge.source)) {
        doneSet.add(edge.source);
        expanded = true;
      }
    }
  }
  const done = [...doneSet].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const base: SelectInput = {
    graph,
    nodeStates,
    done,
    params: params({ target, pPost, margin: target === 60 ? 5 : 0, softMode }),
    budgetRemaining: 0,
    forcedInclude: pick(1.5),
    floorNodes: pick(3),
    todayPrev: pick(2),
  };
  const total = ids.reduce((sum, id) => sum + cEff(base, id), 0);
  const r = rand();
  const budgetRemaining = r < 0.08 ? 0 : Math.round(total * rand() * 0.9);
  return { ...base, budgetRemaining };
}

function randomInstances(count: number, seed: number): SelectInput[] {
  const rand = mulberry32(seed);
  return Array.from({ length: count }, () => randomInstance(rand));
}

// ---------- AC1 / AC2 ----------

describe('ENGINE-02 AC1/AC2 随机 200 组图：硬先修闭合（I1）且不超预算（I2）', () => {
  const instances = randomInstances(200, 4242);

  it('I1 违例数 0', () => {
    let violations = 0;
    for (const input of instances) violations += closureViolations(input, selectNodes(input));
    expect(violations).toBe(0);
  });

  it('I2 违例数 0（新增任务 c_eff 之和 ≤ max(0, 净预算)）', () => {
    let violations = 0;
    for (const input of instances) {
      const result = selectNodes(input);
      if (newCost(input, result) > Math.max(0, input.budgetRemaining) + 1e-9) violations += 1;
    }
    expect(violations).toBe(0);
  });

  it('I6：Done 全部保留，已掌握节点不排新任务', () => {
    let violations = 0;
    for (const input of instances) {
      const result = selectNodes(input);
      const selected = new Set(result.selected);
      for (const id of input.done) if (!selected.has(id)) violations += 1;
      for (const id of result.added) if (!isUnmastered(input, id)) violations += 1;
    }
    expect(violations).toBe(0);
  });

  it('样本有效：多数实例确实排入了新增任务', () => {
    const nonEmpty = instances.filter((input) => selectNodes(input).added.length > 0).length;
    expect(nonEmpty).toBeGreaterThan(150);
  });
});

// ---------- AC3 ----------

describe('ENGINE-02 AC3 同输入同输出（I4）', () => {
  it('同参数跑 50 次，结果集合大小 = 1', () => {
    const [input] = randomInstances(1, 7);
    if (input === undefined) throw new Error('实例生成失败');
    const outputs = new Set<string>();
    for (let i = 0; i < 50; i += 1) outputs.add(JSON.stringify(selectNodes(input)));
    expect(outputs.size).toBe(1);
  });

  it('20 组随机实例各跑 50 次均唯一，且入参不被修改', () => {
    for (const input of randomInstances(20, 99)) {
      const frozen = JSON.stringify(input);
      const outputs = new Set<string>();
      for (let i = 0; i < 50; i += 1) outputs.add(JSON.stringify(selectNodes(input)));
      expect(outputs.size).toBe(1);
      expect(JSON.stringify(input)).toBe(frozen);
    }
  });
});

// ---------- AC4 ----------

describe('ENGINE-02 AC4 1-swap', () => {
  it('100 组随机实例 swap 后收益 ≥ swap 前，且仍满足预算与先修', () => {
    let worse = 0;
    let broken = 0;
    for (const input of randomInstances(100, 2026)) {
      const before = selectNodes({ ...input, params: { ...input.params, swapRounds: 0 } });
      const after = selectNodes(input);
      const gBefore = selectionGain(input, before.selected);
      const gAfter = selectionGain(input, after.selected);
      if (gAfter < gBefore - 1e-9) worse += 1;
      if (closureViolations(input, after) > 0) broken += 1;
      if (newCost(input, after) > Math.max(0, input.budgetRemaining) + 1e-9) broken += 1;
      expect(after.gainBeforeSwap).toBeCloseTo(gBefore, 9);
      expect(after.gainAfterSwap).toBeCloseTo(gAfter, 9);
    }
    expect(worse).toBe(0);
    expect(broken).toBe(0);
  });

  it('固定例：贪心先取高比率小节点，叶节点替换后收益严格提高', () => {
    // p = pFloor → c_eff = minutes；ΔE = w × 0.7
    // A：20 分钟，ΔE 7（比率 0.35）；B：90 分钟，ΔE 21（比率 0.233）；预算 100
    const graph = effective(
      [
        { id: 'A', minutes: 20, weight: 10 },
        { id: 'B', minutes: 90, weight: 30 },
        { id: 'M', minutes: 30, weight: 5 },
      ],
      [makeEdge('M', 'B')],
    );
    const input: SelectInput = {
      graph,
      nodeStates: { A: { p: 0.15 }, B: { p: 0.15 }, M: { p: 0.9 } },
      done: [],
      params: params(),
      budgetRemaining: 100,
    };
    const before = selectNodes({ ...input, params: params({ swapRounds: 0 }) });
    expect(before.added).toEqual(['A']);
    const after = selectNodes(input);
    expect(after.added).toEqual(['B']);
    expect(after.swaps).toEqual([{ out: 'A', in: 'B', delta: expect.closeTo(14, 9) as number }]);
    expect(after.gainAfterSwap).toBeGreaterThan(after.gainBeforeSwap);
    expect(newCost(input, after)).toBeLessThanOrEqual(100);
    expect(closureViolations(input, after)).toBe(0);
  });

  it('有已选后继的节点不能被换出', () => {
    // A→E 硬边；贪心取 A、E 后，替换 A 会破坏闭合，只能考虑换出叶子 E
    const graph = effective(
      [
        { id: 'A', minutes: 20, weight: 10 },
        { id: 'E', minutes: 10, weight: 10 },
        { id: 'B', minutes: 75, weight: 25 },
      ],
      [makeEdge('A', 'E')],
    );
    const input: SelectInput = {
      graph,
      nodeStates: {},
      done: [],
      params: params(),
      budgetRemaining: 100,
    };
    const result = selectNodes(input);
    for (const swap of result.swaps) expect(swap.out).not.toBe('A');
    expect(closureViolations(input, result)).toBe(0);
  });

  it('强制纳入与保底阶段加入的节点不被 1-swap 换出', () => {
    const graph = effective(
      [
        { id: 'F', minutes: 20, weight: 5 },
        { id: 'L', minutes: 20, weight: 5 },
        { id: 'B', minutes: 90, weight: 40 },
      ],
      [],
    );
    const result = selectNodes({
      graph,
      nodeStates: {},
      done: [],
      params: params(),
      budgetRemaining: 100,
      forcedInclude: ['F'],
      floorNodes: ['L'],
    });
    expect(result.added).toContain('F');
    expect(result.added).toContain('L');
    expect(result.swaps).toEqual([]);
  });
});

// ---------- AC5 ----------

describe('ENGINE-02 AC5 零净预算', () => {
  it('Done 非空且强制项闭包需要正耗时：S 保留 Done，强制项告警，新排任务为空', () => {
    const graph = effective(
      [
        { id: 'D1', minutes: 30, weight: 10 },
        { id: 'P', minutes: 30, weight: 10 },
        { id: 'F', minutes: 30, weight: 10 },
        { id: 'X', minutes: 15, weight: 40 },
      ],
      [makeEdge('P', 'F')],
    );
    const input: SelectInput = {
      graph,
      nodeStates: { D1: { p: 0.9 }, P: { p: 0.2 }, F: { p: 0.2 }, X: { p: 0.1 } },
      done: ['D1'],
      params: params(),
      budgetRemaining: 0,
      forcedInclude: ['F'],
      floorNodes: ['X'],
    };
    const result = selectNodes(input);
    expect(result.selected).toEqual(['D1']);
    expect(result.added).toEqual([]);
    expect(result.warnings.some((w) => w.includes('F') && w.includes('超出剩余预算'))).toBe(true);
  });

  it('空图不抛错，结果为空', () => {
    const result = selectNodes({
      graph: effective([], []),
      nodeStates: {},
      done: [],
      params: params(),
      budgetRemaining: 0,
    });
    expect(result.selected).toEqual([]);
    expect(result.added).toEqual([]);
  });

  it('负净预算（锁定时长超出）同样不排新增任务，且不误报保底超 60%', () => {
    const result = selectNodes({
      graph: effective([{ id: 'A', minutes: 20, weight: 10 }], []),
      nodeStates: {},
      done: [],
      params: params(),
      budgetRemaining: -30,
      floorNodes: ['A'],
    });
    expect(result.added).toEqual([]);
    expect(result.warnings).toEqual([]);
  });

  it('已完成节点的前置自检失败后，新排任务仍对未掌握硬先修闭合且 Done 保留', () => {
    const graph = effective(
      [
        { id: 'P', minutes: 30, weight: 10 },
        { id: 'D', minutes: 30, weight: 10 },
        { id: 'X', minutes: 20, weight: 20 },
      ],
      [makeEdge('P', 'D'), makeEdge('P', 'X')],
    );
    const result = selectNodes({
      graph,
      nodeStates: { P: { p: 0.4 }, D: { p: 0.9 }, X: { p: 0.15 } },
      done: ['D'],
      params: params(),
      budgetRemaining: 50,
    });
    expect(result.selected).toContain('D');
    // X 依赖未掌握的 P，因此必须同时纳入 P 与 X
    expect(result.added).toEqual(['P', 'X']);
  });
});

// ---------- 规格细节 ----------

describe('ENGINE-02 §4.4 细节', () => {
  it('强制纳入优先于比率贪心，并整体纳入未掌握闭包', () => {
    const graph = effective(
      [
        { id: 'P', minutes: 30, weight: 1 },
        { id: 'F', minutes: 30, weight: 1 },
        { id: 'G', minutes: 30, weight: 50 },
      ],
      [makeEdge('P', 'F')],
    );
    const result = selectNodes({
      graph,
      nodeStates: {},
      done: [],
      params: params(),
      budgetRemaining: 60,
      forcedInclude: ['F'],
    });
    expect(result.added).toEqual(['P', 'F']);
    expect(result.picks[0]).toMatchObject({ nodeId: 'F', phase: 'forced' });
  });

  it('闭包在已掌握节点处截断', () => {
    const graph = effective(
      [
        { id: 'R', minutes: 30, weight: 5 },
        { id: 'M', minutes: 30, weight: 5 },
        { id: 'V', minutes: 30, weight: 20 },
      ],
      [makeEdge('R', 'M'), makeEdge('M', 'V')],
    );
    const result = selectNodes({
      graph,
      nodeStates: { M: { p: 0.9 } },
      done: [],
      params: params(),
      budgetRemaining: 30,
    });
    expect(result.added).toEqual(['V']);
  });

  it('保底节点按比率降序预留，占用 > 60% 净预算时告警', () => {
    const graph = effective(
      [
        { id: 'L1', minutes: 20, weight: 4 },
        { id: 'L2', minutes: 20, weight: 8 },
        { id: 'H', minutes: 20, weight: 40 },
      ],
      [],
    );
    const result = selectNodes({
      graph,
      nodeStates: {},
      done: [],
      params: params(),
      budgetRemaining: 60,
      floorNodes: ['L1', 'L2'],
    });
    expect(result.picks.slice(0, 2).map((p) => [p.nodeId, p.phase])).toEqual([
      ['L2', 'floor'],
      ['L1', 'floor'],
    ]);
    expect(result.floor).toEqual(['L2', 'L1']);
    expect(result.warnings).toContain('时间极紧，保底考点已占去超过 60% 预算');
  });

  it('保底占用恰为 60% 时不告警', () => {
    const graph = effective(
      [
        { id: 'L1', minutes: 30, weight: 4 },
        { id: 'L2', minutes: 30, weight: 8 },
      ],
      [],
    );
    const result = selectNodes({
      graph,
      nodeStates: {},
      done: [],
      params: params(),
      budgetRemaining: 100,
      floorNodes: ['L1', 'L2'],
    });
    expect(result.floor).toEqual(['L2', 'L1']);
    expect(result.warnings).not.toContain('时间极紧，保底考点已占去超过 60% 预算');
  });

  it('比率贪心按 gain/cost 取最大，并列按 nodeId 升序', () => {
    const graph = effective(
      [
        { id: 'b', minutes: 20, weight: 10 },
        { id: 'a', minutes: 20, weight: 10 },
        { id: 'c', minutes: 20, weight: 20 },
      ],
      [],
    );
    const result = selectNodes({
      graph,
      nodeStates: {},
      done: [],
      params: params({ swapRounds: 0 }),
      budgetRemaining: 40,
    });
    expect(result.added).toEqual(['c', 'a']);
    expect(result.rank).toEqual({ c: 1, a: 2 });
  });

  it('discount 模式：未满足软先修的节点得分打折，promote 模式软边成为约束', () => {
    const nodes: NodeSpec[] = [
      { id: 'S', minutes: 60, weight: 1 },
      { id: 'T', minutes: 20, weight: 10 },
      { id: 'U', minutes: 20, weight: 9 },
    ];
    const edges = [makeEdge('S', 'T', 'soft')];
    const discount = selectNodes({
      graph: effective(nodes, edges, 'discount'),
      nodeStates: {},
      done: [],
      params: params({ swapRounds: 0 }),
      budgetRemaining: 20,
    });
    // T: 7 × 0.85 = 5.95 < U: 6.3 → 选 U
    expect(discount.added).toEqual(['U']);
    const promote = selectNodes({
      graph: effective(nodes, edges, 'promote'),
      nodeStates: {},
      done: [],
      params: params({ softMode: 'promote', swapRounds: 0 }),
      budgetRemaining: 100,
    });
    expect(promote.added.indexOf('S')).toBeLessThan(promote.added.indexOf('T'));
    expect(closureViolations(
      {
        graph: effective(nodes, edges, 'promote'),
        nodeStates: {},
        done: [],
        params: params({ softMode: 'promote' }),
        budgetRemaining: 100,
      },
      promote,
    )).toBe(0);
  });

  it('target=60 且未达线时按深度与难度惩罚，偏好浅易节点；达线后切回普通比率继续填充', () => {
    const nodes: NodeSpec[] = [
      { id: 'easy', minutes: 20, weight: 10, difficulty: 1 },
      { id: 'hard', minutes: 20, weight: 11, difficulty: 5 },
    ];
    const graph = effective(nodes, []);
    const p80 = selectNodes({
      graph,
      nodeStates: {},
      done: [],
      params: params({ swapRounds: 0 }),
      budgetRemaining: 20,
    });
    expect(p80.added).toEqual(['hard']);
    const p60 = selectNodes({
      graph,
      nodeStates: {},
      done: [],
      params: params({ target: 60, pPost: 0.7, margin: 5, swapRounds: 0 }),
      budgetRemaining: 20,
    });
    expect(p60.added).toEqual(['easy']);

    // 已达线（基础分 70 ≥ 65）：不加深度/难度惩罚，选比率更高的 hard，且继续填充不提前停止
    const reached = selectNodes({
      graph: effective(
        [
          { id: 'base', minutes: 20, weight: 78, difficulty: 1 },
          { id: 'easy', minutes: 20, weight: 10, difficulty: 1 },
          { id: 'hard', minutes: 20, weight: 12, difficulty: 5 },
        ],
        [],
      ),
      nodeStates: { base: { p: 0.9 } },
      done: ['base'],
      params: params({ target: 60, pPost: 0.7, margin: 5, swapRounds: 0 }),
      budgetRemaining: 20,
    });
    expect(reached.added).toEqual(['hard']);
  });

  it('今日稳定性加成：昨日计划中的节点得分 × stabilityBoost', () => {
    const graph = effective(
      [
        { id: 'a', minutes: 20, weight: 11 },
        { id: 'b', minutes: 20, weight: 10 },
      ],
      [],
    );
    const base = {
      graph,
      nodeStates: {},
      done: [],
      params: params({ swapRounds: 0 }),
      budgetRemaining: 20,
    };
    expect(selectNodes(base).added).toEqual(['a']);
    expect(selectNodes({ ...base, todayPrev: ['b'] }).added).toEqual(['b']);
  });

  it('pPost ≤ pFloor：入口拒绝，告警且不排新增任务', () => {
    const result = selectNodes({
      graph: effective([{ id: 'A', minutes: 20, weight: 10 }], []),
      nodeStates: {},
      done: ['Z'],
      params: params({ pPost: 0.15, pFloor: 0.15 }),
      budgetRemaining: 100,
    });
    expect(result.added).toEqual([]);
    expect(result.selected).toEqual(['Z']);
    expect(result.warnings.some((w) => w.includes('pPost'))).toBe(true);
  });

  it('未知强制节点给出告警并跳过', () => {
    const result = selectNodes({
      graph: effective([{ id: 'A', minutes: 20, weight: 10 }], []),
      nodeStates: {},
      done: [],
      params: params(),
      budgetRemaining: 100,
      forcedInclude: ['ghost'],
    });
    expect(result.warnings.some((w) => w.includes('ghost'))).toBe(true);
    expect(result.added).toEqual(['A']);
  });
});
