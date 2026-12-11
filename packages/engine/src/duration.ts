/** ENGINE-07，§4.7 的阅读估时与 v2.0 读练融合。 */
import type { KnowledgeNode, PageSpan } from '@examgraph/schema';

export type DurationNode = Pick<KnowledgeNode, 'id' | 'nodeType' | 'difficulty'> & {
  pageSpan: Pick<PageSpan, 'from' | 'to'>;
};

/** 同时接受学习题的枚举题型和真题的自由题型名称。 */
export interface DurationQuestion {
  nodeId: string;
  qtype: string;
}

export interface EstimateDurationInput {
  node: DurationNode;
  /** 调用方提供的实际练习估时，优先于按题型汇总。显式零分钟有效。 */
  practiceMinutes?: number;
  questions?: readonly DurationQuestion[];
  /** 每题分钟由调用方显式配置，题型没有内置默认值。 */
  minutesByQtype?: Readonly<Record<string, number>>;
}

export interface DurationEstimate {
  minutes: number;
  readingMinutes: number;
  /** 缺少完整练习估时则为 undefined，minutes 回退为 readingMinutes。 */
  practiceMinutes: number | undefined;
  warnings: string[];
}

const READING_BASE: Record<DurationNode['nodeType'], number> = {
  concept: 15,
  calculation: 25,
  derivation: 30,
  comprehensive: 35,
};

function clampMinutes(minutes: number): number {
  return Math.min(90, Math.max(15, minutes));
}

function assertPracticeMinutes(minutes: number): void {
  if (!Number.isFinite(minutes) || minutes < 0) {
    throw new RangeError('练习分钟必须是有限非负数');
  }
}

/** 阅读估时沿用 §4.7 基础式，页幅包含 from/to 两个端点。 */
export function estimateReadingMinutes(node: DurationNode): number {
  const pages = node.pageSpan.to - node.pageSpan.from + 1;
  return clampMinutes(READING_BASE[node.nodeType] + 2 * pages + 5 * (node.difficulty - 3));
}

/** 缺题目或任何相关题型未配置时，整个练习估时暂缺，避免低估总练习量。 */
function practiceMinutesFromQuestions(input: EstimateDurationInput): number | undefined {
  const questions = (input.questions ?? []).filter((question) => question.nodeId === input.node.id);
  if (questions.length === 0) return undefined;
  let total = 0;
  for (const question of questions) {
    const table = input.minutesByQtype;
    if (table === undefined || !Object.hasOwn(table, question.qtype)) return undefined;
    const minutes = table[question.qtype];
    if (minutes === undefined) return undefined;
    assertPracticeMinutes(minutes);
    total += minutes;
  }
  return total;
}

/** 有练习后可重复调用重算。输入不被修改，返回未舍入的分钟数。 */
export function estimateDuration(input: EstimateDurationInput): DurationEstimate {
  const readingMinutes = estimateReadingMinutes(input.node);
  const practiceMinutes = input.practiceMinutes ?? practiceMinutesFromQuestions(input);
  if (practiceMinutes === undefined) {
    return {
      minutes: readingMinutes,
      readingMinutes,
      practiceMinutes,
      warnings: ['PRACTICE_ESTIMATE_UNAVAILABLE'],
    };
  }
  assertPracticeMinutes(practiceMinutes);
  return {
    minutes: clampMinutes(0.6 * readingMinutes + 0.4 * practiceMinutes),
    readingMinutes,
    practiceMinutes,
    warnings: [],
  };
}
