import { DiagramSpecSchema, type DiagramSpec } from '@examgraph/schema';

/** §5.10 C2：label 在原文中的命中比例下限 */
export const ANCHOR_RATE_MIN = 0.8;
/** §5.10 规则 3：每个 label 的字数上限 */
export const MAX_LABEL_LENGTH = 18;
/** §5.10 规则 3：不计入锚定分母的连接词例外 */
export const EXCEPTION_LABELS: readonly string[] = [
  '是',
  '否',
  '超时',
  '失败',
  '成功',
  '开始',
  '结束',
];

export type DiagramViolationAxis = 'C1' | 'C2' | 'C3' | 'C4';

/** 可直接拼进重写提示词的违规项 */
export interface DiagramViolation {
  axis: DiagramViolationAxis;
  detail: string;
}

/** 依赖外部口径、当前无法判定的检查项（D9：sequence 时间顺序来源） */
export interface DiagramUnresolved {
  axis: 'C3';
  detail: string;
}

export interface DiagramValidationContext {
  /** 讲义正文（锚定与术语一致性的主来源） */
  lectureText: string;
  /** 该节点原页文本（仅参与 C2 锚定，不参与 C4） */
  pageText?: string;
  /** 该节点术语表 */
  terms: readonly string[];
  /** sequence 的时间顺序来源，由调用方按讲义或原页块序给出（D9 裁决） */
  timeOrder?: readonly string[];
}

export interface DiagramValidationResult {
  passed: boolean;
  violations: DiagramViolation[];
  unresolved: DiagramUnresolved[];
  /** C2 的节点加权锚定统计（例外词不计入 total） */
  anchor: { hits: number; total: number; rate: number };
}

function normalize(text: string): string {
  return text.replace(/[\s\u3000]+/gu, '').toLowerCase();
}

function isExceptionLabel(label: string): boolean {
  const normalized = normalize(label);
  return EXCEPTION_LABELS.some((item) => normalize(item) === normalized);
}

/** 原词命中，或标签由多个原文片段直接组合而成 */
function isAnchored(label: string, sources: readonly string[]): boolean {
  const normalizedLabel = normalize(label);
  if (normalizedLabel.length === 0) return false;
  if (sources.some((source) => source.includes(normalizedLabel))) return true;

  const segments = label
    .split(/[、，,；;：:/\s]+/u)
    .map((segment) => normalize(segment))
    .filter((segment) => segment.length > 0);
  return (
    segments.length > 1 &&
    segments.every((segment) => sources.some((source) => source.includes(segment)))
  );
}

function findCycle(spec: DiagramSpec): string[] | null {
  const adjacency = new Map<string, string[]>();
  for (const node of spec.nodes) adjacency.set(node.id, []);
  for (const edge of spec.edges) adjacency.get(edge.from)?.push(edge.to);

  const state = new Map<string, 'visiting' | 'done'>();
  const stack: string[] = [];

  const visit = (id: string): string[] | null => {
    const current = state.get(id);
    if (current === 'visiting') {
      const start = stack.lastIndexOf(id);
      return [...stack.slice(start), id];
    }
    if (current === 'done') return null;

    state.set(id, 'visiting');
    stack.push(id);
    for (const next of adjacency.get(id) ?? []) {
      const cycle = visit(next);
      if (cycle !== null) return cycle;
    }
    stack.pop();
    state.set(id, 'done');
    return null;
  };

  for (const node of spec.nodes) {
    if (state.has(node.id)) continue;
    const cycle = visit(node.id);
    if (cycle !== null) return cycle;
  }
  return null;
}

function checkStructure(
  input: unknown,
  violations: DiagramViolation[],
): DiagramSpec | null {
  const parsed = DiagramSpecSchema.safeParse(input);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const path = issue.path.map((part) => String(part)).join('.');
      violations.push({
        axis: 'C1',
        detail: path.length > 0 ? `结构不合法（${path}）：${issue.message}` : `结构不合法：${issue.message}`,
      });
    }
    return null;
  }

  const spec = parsed.data;
  const seen = new Set<string>();
  for (const node of spec.nodes) {
    if (seen.has(node.id)) {
      violations.push({ axis: 'C1', detail: `节点 id 重复：「${node.id}」` });
    }
    seen.add(node.id);
    if (node.label.length > MAX_LABEL_LENGTH) {
      violations.push({
        axis: 'C1',
        detail: `节点「${node.id}」的 label「${node.label}」超过 ${MAX_LABEL_LENGTH} 字`,
      });
    }
  }

  for (const [index, edge] of spec.edges.entries()) {
    if (edge.label !== undefined && edge.label.length > MAX_LABEL_LENGTH) {
      violations.push({
        axis: 'C1',
        detail: `第 ${index + 1} 条边的 label「${edge.label}」超过 ${MAX_LABEL_LENGTH} 字`,
      });
    }
  }

  if (spec.evidence.length === 0) {
    violations.push({ axis: 'C1', detail: '缺少证据：必须挂至少 1 条真实证据' });
  }
  for (const [index, evidence] of spec.evidence.entries()) {
    if (evidence.blocks.length === 0) {
      violations.push({
        axis: 'C1',
        detail: `第 ${index + 1} 条证据没有 block：${evidence.docId} 第 ${evidence.page} 页`,
      });
    }
  }

  return spec;
}

function checkAnchoring(
  spec: DiagramSpec,
  context: DiagramValidationContext,
  violations: DiagramViolation[],
): DiagramValidationResult['anchor'] {
  const sources = [normalize(context.lectureText)];
  if (context.pageText !== undefined) sources.push(normalize(context.pageText));

  const checked = spec.nodes.filter((node) => !isExceptionLabel(node.label));
  const unanchored: string[] = [];
  let hits = 0;
  for (const node of checked) {
    if (isAnchored(node.label, sources)) {
      hits += 1;
    } else {
      unanchored.push(node.label);
    }
  }

  const total = checked.length;
  const rate = total === 0 ? 1 : hits / total;
  if (total > 0 && rate < ANCHOR_RATE_MIN) {
    const labels = [...new Set(unanchored)].map((label) => `「${label}」`).join('');
    violations.push({
      axis: 'C2',
      detail: `标签锚定率 ${rate.toFixed(4)} 低于 ${ANCHOR_RATE_MIN}；未锚定 label：${labels}`,
    });
  }

  return { hits, total, rate };
}

function checkCompare(
  spec: DiagramSpec,
  violations: DiagramViolation[],
): void {
  if (spec.edges.length > 0) {
    violations.push({
      axis: 'C3',
      detail: `compare 必须 edges 为空（用 nodes.group 表示列），当前有 ${spec.edges.length} 条边`,
    });
  }

  const groupIds = new Set((spec.groups ?? []).map((group) => group.id));
  const missing = spec.nodes.filter((node) => node.group === undefined).map((node) => node.id);
  if (missing.length > 0) {
    violations.push({
      axis: 'C3',
      detail: `compare 的每个节点都必须声明 group（列）：${missing.map((id) => `「${id}」`).join('')}`,
    });
  }

  if (spec.groups !== undefined) {
    for (const node of spec.nodes) {
      if (node.group !== undefined && !groupIds.has(node.group)) {
        violations.push({
          axis: 'C3',
          detail: `节点「${node.id}」的 group「${node.group}」不在 groups 中`,
        });
      }
    }
  }
}

function checkTopology(
  spec: DiagramSpec,
  context: DiagramValidationContext,
  violations: DiagramViolation[],
  unresolved: DiagramUnresolved[],
): void {
  const nodeIds = new Set(spec.nodes.map((node) => node.id));
  for (const edge of spec.edges) {
    if (!nodeIds.has(edge.from) || !nodeIds.has(edge.to)) {
      violations.push({
        axis: 'C3',
        detail: `边「${edge.from} → ${edge.to}」的端点不存在`,
      });
    }
  }

  if (spec.kind === 'compare') {
    checkCompare(spec, violations);
    return;
  }

  if (spec.kind === 'flow' || spec.kind === 'tree') {
    const cycle = findCycle(spec);
    if (cycle !== null) {
      violations.push({ axis: 'C3', detail: `存在环：${cycle.join(' → ')}` });
    }
  }

  if (spec.kind === 'sequence') {
    if (context.timeOrder === undefined) {
      unresolved.push({
        axis: 'C3',
        detail: 'sequence 缺少时间顺序来源（调用方未提供 timeOrder），已跳过方向校验',
      });
    } else {
      const order = new Map<string, number>();
      context.timeOrder.forEach((id, index) => {
        if (!order.has(id)) order.set(id, index);
      });
      for (const node of spec.nodes) {
        if (!order.has(node.id)) {
          violations.push({
            axis: 'C3',
            detail: `sequence 时间顺序未覆盖节点「${node.id}」`,
          });
        }
      }
      for (const edge of spec.edges) {
        const from = order.get(edge.from);
        const to = order.get(edge.to);
        if (from === undefined || to === undefined) continue;
        if (from >= to) {
          violations.push({
            axis: 'C3',
            detail: `sequence 边「${edge.from} → ${edge.to}」不符合时间顺序`,
          });
        }
      }
    }
  }

  const incident = new Set<string>();
  for (const edge of spec.edges) {
    incident.add(edge.from);
    incident.add(edge.to);
  }
  const isolated = spec.nodes.filter((node) => !incident.has(node.id)).map((node) => node.id);
  if (isolated.length > 0) {
    violations.push({
      axis: 'C3',
      detail: `存在孤立节点（除 legend）：${isolated.map((id) => `「${id}」`).join('')}`,
    });
  }
}

function checkTerms(
  spec: DiagramSpec,
  context: DiagramValidationContext,
  violations: DiagramViolation[],
): void {
  const sources = [normalize(context.lectureText), ...context.terms.map(normalize)];

  const labels = new Set<string>();
  for (const node of spec.nodes) {
    if (!isExceptionLabel(node.label)) labels.add(node.label);
  }
  for (const edge of spec.edges) {
    if (edge.label !== undefined && !isExceptionLabel(edge.label)) labels.add(edge.label);
  }

  for (const label of labels) {
    if (!isAnchored(label, sources)) {
      violations.push({
        axis: 'C4',
        detail: `术语「${label}」未在 terms 或讲义中出现`,
      });
    }
  }
}

/**
 * §5.10 图表校验器 C1–C4（纯函数）。
 *
 * D9 裁决（2026-12-13，负责人确认）：
 * - compare 只验「nodes.group 为列 + edges 为空」，C3 孤立点规则对 compare 豁免；
 * - sequence 的时间顺序由调用方通过 `timeOrder` 传入，缺失时记 unresolved 而非违规。
 */
export function validateDiagramSpec(
  input: unknown,
  context: DiagramValidationContext,
): DiagramValidationResult {
  const violations: DiagramViolation[] = [];
  const unresolved: DiagramUnresolved[] = [];

  const spec = checkStructure(input, violations);
  if (spec === null) {
    return {
      passed: false,
      violations,
      unresolved,
      anchor: { hits: 0, total: 0, rate: 0 },
    };
  }

  const anchor = checkAnchoring(spec, context, violations);
  checkTopology(spec, context, violations, unresolved);
  checkTerms(spec, context, violations);

  return { passed: violations.length === 0, violations, unresolved, anchor };
}
