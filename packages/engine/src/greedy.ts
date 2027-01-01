/**
 * ENGINE-02 —— 闭包比率贪心 + 1-swap 局部改进（§4.4，数值模型见 §4.2，不变量见 §4.10）。
 *
 * 已确认口径（2026-12-11，docs/handoff.md §十一）：
 * - 未掌握 ⇔ 不在 Done 且 p_v < p′；缺状态的节点按 pFloor（全红基线）；
 * - pPost ≤ pFloor 时 c_eff 无定义：入口拒绝，告警且不排任何新增任务；
 * - softFactor：discount 模式下，u 存在不在 S ∪ H 中且未掌握的软先修（未被置信度门槛排除）时
 *   乘 (1 − softDiscount)；promote 模式下软边已是约束边，系数恒为 1；
 * - 1-swap 目标 G(S) = Σ_{u ∈ S \ Done} ΔE(u) · softFactor(u, S)；只换出无已选后继的叶子，
 *   Done 与强制 / 保底阶段加入的节点不可换出；改进量并列时按 (换出 id, 换入 id) 升序。
 *
 * 纯函数：不读时间、无随机、不修改入参；所有遍历按 id 的 UTF-16 码元序，保证同输入同输出。
 */
import { SelectionModel, compareId, type SelectInput } from './closure.js';

export type { SelectInput } from './closure.js';

export type SelectPhase = 'forced' | 'floor' | 'greedy' | 'swap';

export interface SelectPick {
  nodeId: string;
  phase: SelectPhase;
  /** 本次一并加入的未掌握闭包（前置在前） */
  closure: string[];
  cost: number;
  gain: number;
  score: number;
}

export interface SelectSwap {
  out: string;
  in: string;
  delta: number;
}

export interface SelectResult {
  /** S（含 Done），按 id 升序 */
  selected: string[];
  /** S \ Done，按入选顺序（rank，同一次入选内前置在前） */
  added: string[];
  /** S \ Done 中每个节点的入选序号，供装箱「同层按入选 rank 升序」使用 */
  rank: Record<string, number>;
  /** 入选历史（含被 1-swap 换出前的记录） */
  picks: SelectPick[];
  /** 保底阶段实际预留的节点，按预留顺序 */
  floor: string[];
  /** S \ Done 的 c_eff 之和 */
  budgetUsed: number;
  gainBeforeSwap: number;
  gainAfterSwap: number;
  swaps: SelectSwap[];
  warnings: string[];
}

const SWAP_EPSILON = 1e-9;
const FLOOR_WARN_RATIO = 0.6;
const FLOOR_WARNING = '时间极紧，保底考点已占去超过 60% 预算';

function sum(ids: readonly string[], f: (id: string) => number): number {
  let total = 0;
  for (const id of ids) total += f(id);
  return total;
}

/** 1-swap 的目标函数 G(S)：S \ Done 上经软先修折扣后的增量得分之和 */
export function selectionGain(input: SelectInput, selected: Iterable<string>): number {
  const model = new SelectionModel(input);
  const set = new Set(selected);
  const inSet = (id: string): boolean => set.has(id);
  let total = 0;
  for (const id of [...set].sort(compareId)) total += model.contribution(id, inSet);
  return total;
}

export function selectNodes(input: SelectInput): SelectResult {
  const { params } = input;
  if (!Number.isFinite(input.budgetRemaining)) throw new RangeError('净预算必须是有限数');

  const warnings: string[] = [];
  const doneSet = new Set<string>(input.done);
  const S = new Set<string>(doneSet);
  const rank = new Map<string, number>();
  const picks: SelectPick[] = [];
  const floor: string[] = [];
  const swaps: SelectSwap[] = [];
  const finish = (model: SelectionModel | null, used: number, before: number, after: number) => {
    const added = [...S]
      .filter((id) => !doneSet.has(id))
      .sort(
        (a, b) =>
          (rank.get(a) ?? 0) - (rank.get(b) ?? 0) || (model?.byTopo(a, b) ?? compareId(a, b)),
      );
    return {
      selected: [...S].sort(compareId),
      added,
      rank: Object.fromEntries(added.map((id) => [id, rank.get(id) ?? 0])),
      picks,
      floor,
      budgetUsed: used,
      gainBeforeSwap: before,
      gainAfterSwap: after,
      swaps,
      warnings,
    };
  };

  if (!(params.pPost > params.pFloor)) {
    warnings.push(`参数无效：pPost（${params.pPost}）必须大于 pFloor（${params.pFloor}），未排新增任务`);
    return finish(null, 0, 0, 0);
  }

  const model = new SelectionModel(input);
  const budget = input.budgetRemaining;
  let used = 0;
  let counter = 0;
  const protectedIds = new Set<string>(doneSet);
  const inS = (id: string): boolean => S.has(id);

  const pendingOf = (v: string): string[] => model.pendingClosure(v, S);
  const gainOf = (pending: readonly string[]): number => {
    const pendingSet = new Set(pending);
    const inSOrPending = (id: string): boolean => S.has(id) || pendingSet.has(id);
    return sum(pending, (u) => model.deltaE(u) * model.softFactor(u, inSOrPending));
  };
  const commit = (pick: SelectPick, protect: boolean): void => {
    counter += 1;
    for (const u of pick.closure) {
      S.add(u);
      rank.set(u, counter);
      if (protect) protectedIds.add(u);
    }
    used += pick.cost;
    picks.push(pick);
  };

  // 1a. 强制纳入：按给定顺序，闭包超出剩余预算时告警跳过
  for (const v of [...new Set(input.forcedInclude ?? [])]) {
    if (!model.nodes.has(v)) {
      warnings.push(`强制纳入节点 ${v} 不在图谱中，已跳过`);
      continue;
    }
    const pending = pendingOf(v);
    if (pending.length === 0) continue;
    const cost = sum(pending, (u) => model.costOf(u));
    if (used + cost > budget) {
      warnings.push(`强制纳入节点 ${v} 的前置闭包超出剩余预算，已跳过`);
      continue;
    }
    const gain = gainOf(pending);
    commit(
      { nodeId: v, phase: 'forced', closure: pending, cost, gain, score: cost > 0 ? gain / cost : 0 },
      true,
    );
  }

  // 1b. 保底预留：按闭包比率降序（并列 id 升序）
  const floorOrder = [...new Set(input.floorNodes ?? [])]
    .filter((v) => model.unmastered(v) && !S.has(v))
    .map((v) => {
      const pending = pendingOf(v);
      const cost = sum(pending, (u) => model.costOf(u));
      return { v, ratio: cost > 0 ? gainOf(pending) / cost : 0 };
    })
    .sort((a, b) => b.ratio - a.ratio || compareId(a.v, b.v));
  let floorUsed = 0;
  for (const { v } of floorOrder) {
    const pending = pendingOf(v);
    const cost = sum(pending, (u) => model.costOf(u));
    if (cost === 0 || used + cost > budget) continue;
    const gain = gainOf(pending);
    commit({ nodeId: v, phase: 'floor', closure: pending, cost, gain, score: gain / cost }, true);
    floor.push(v);
    floorUsed += cost;
  }
  if (floorUsed > 0 && floorUsed > budget * FLOOR_WARN_RATIO) warnings.push(FLOOR_WARNING);

  // 2. 比率贪心
  const theta = params.target + params.margin;
  let eHat = 0;
  for (const id of model.ids) {
    const node = model.nodes.get(id);
    if (node !== undefined) eHat += node.weight.value * model.p(id);
  }
  for (const id of model.ids) if (S.has(id)) eHat += model.deltaE(id);
  const todayPrev = new Set(input.todayPrev ?? []);
  const candidates = model.ids.filter((id) => model.unmastered(id));

  for (;;) {
    let best: SelectPick | null = null;
    const penalize = params.target === 60 && eHat < theta;
    for (const v of candidates) {
      if (S.has(v)) continue;
      const pending = pendingOf(v);
      const cost = sum(pending, (u) => model.costOf(u));
      if (cost === 0 || used + cost > budget) continue;
      const gain = gainOf(pending);
      if (!(gain > 0)) continue;
      let score = gain / cost;
      if (penalize) {
        const difficulty = model.nodes.get(v)?.difficulty ?? 1;
        score /= (1 + 0.2 * model.hardDepth(v)) * (1 + 0.15 * (difficulty - 1));
      }
      if (todayPrev.has(v)) score *= params.stabilityBoost;
      if (best === null || score > best.score) {
        best = { nodeId: v, phase: 'greedy', closure: pending, cost, gain, score };
      }
    }
    if (best === null) break;
    commit(best, false);
    eHat += sum(best.closure, (u) => model.deltaE(u));
  }

  // 3. 1-swap：换出无已选后继的叶子，换入一个候选的未掌握闭包
  const gainBeforeSwap = sum([...S].sort(compareId), (id) => model.contribution(id, inS));
  for (let round = 0; round < params.swapRounds; round += 1) {
    const leaves = [...S]
      .filter((id) => !protectedIds.has(id) && model.unmastered(id) && !model.hasSuccessorIn(id, S))
      .sort(compareId);
    let best: { leaf: string; v: string; pending: string[]; cost: number; delta: number } | null =
      null;
    for (const leaf of leaves) {
      const leafCost = model.costOf(leaf);
      for (const v of candidates) {
        if (S.has(v)) continue;
        const closure = model.closure(v);
        if (closure.includes(leaf)) continue;
        const pending = closure.filter((u) => !S.has(u));
        const cost = sum(pending, (u) => model.costOf(u));
        if (used - leafCost + cost > budget) continue;

        const pendingSet = new Set(pending);
        const inAfter = (id: string): boolean => (id !== leaf && S.has(id)) || pendingSet.has(id);
        const affected = new Set<string>([leaf, ...pending, ...model.softSuccessors(leaf)]);
        for (const u of pending) for (const s of model.softSuccessors(u)) affected.add(s);
        let delta = 0;
        for (const u of [...affected].sort(compareId)) {
          delta += model.contribution(u, inAfter) - model.contribution(u, inS);
        }
        if (delta > SWAP_EPSILON && (best === null || delta > best.delta)) {
          best = { leaf, v, pending, cost, delta };
        }
      }
    }
    if (best === null) break;
    S.delete(best.leaf);
    rank.delete(best.leaf);
    const gain = gainOf(best.pending);
    commit(
      {
        nodeId: best.v,
        phase: 'swap',
        closure: best.pending,
        cost: best.cost,
        gain,
        score: best.cost > 0 ? gain / best.cost : 0,
      },
      false,
    );
    used = sum(
      [...S].filter((id) => !doneSet.has(id)),
      (id) => model.costOf(id),
    );
    swaps.push({ out: best.leaf, in: best.v, delta: best.delta });
  }
  const gainAfterSwap = sum([...S].sort(compareId), (id) => model.contribution(id, inS));

  const budgetUsed = sum(
    [...S].filter((id) => !doneSet.has(id)),
    (id) => model.costOf(id),
  );
  return finish(model, budgetUsed, gainBeforeSwap, gainAfterSwap);
}
