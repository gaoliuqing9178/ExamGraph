/** WEB-05 微测页辅助（纯函数）。 */
import type { NodeStudyState } from '@examgraph/schema';

import type { QuizQuestionProjection } from '../api/client.js';

export type ManualColor = 'red' | 'yellow' | 'green';

export const MANUAL_COLORS: Record<ManualColor, { p: number; label: string; description: string }> = {
  red: { p: 0.15, label: '红', description: '基本不会' },
  yellow: { p: 0.55, label: '黄', description: '有印象' },
  green: { p: 0.9, label: '绿', description: '已掌握' },
};

export const MANUAL_COLOR_ORDER: ManualColor[] = ['red', 'yellow', 'green'];

export interface ChapterGroup {
  chapterId: string;
  chapterTitle: string;
  questions: QuizQuestionProjection[];
}

export function groupQuizByChapter(
  questions: readonly QuizQuestionProjection[],
  chapters: readonly { id: string; title: string; order: number }[],
): ChapterGroup[] {
  const sortedChapters = [...chapters].sort((a, b) => a.order - b.order);
  const titles = new Map(sortedChapters.map((chapter) => [chapter.id, chapter.title]));
  const order = new Map(sortedChapters.map((chapter, index) => [chapter.id, index]));
  const buckets = new Map<string, QuizQuestionProjection[]>();
  for (const question of questions) {
    const list = buckets.get(question.chapterId);
    if (list === undefined) buckets.set(question.chapterId, [question]);
    else list.push(question);
  }
  const chapterIds = [...buckets.keys()].sort((a, b) => {
    const ia = order.get(a);
    const ib = order.get(b);
    if (ia !== undefined && ib !== undefined) return ia - ib;
    if (ia !== undefined) return -1;
    if (ib !== undefined) return 1;
    return a.localeCompare(b);
  });
  return chapterIds.map((chapterId) => ({
    chapterId,
    chapterTitle: titles.get(chapterId) ?? chapterId,
    questions: buckets.get(chapterId) ?? [],
  }));
}

export function aggregateNodeResults(
  questions: readonly { id: string; nodeId: string }[],
  results: Readonly<Record<string, { correct: boolean }>>,
): Record<string, { correct: number; total: number }> {
  const out: Record<string, { correct: number; total: number }> = {};
  for (const question of questions) {
    const result = results[question.id];
    if (result === undefined) continue;
    const current = out[question.nodeId] ?? { correct: 0, total: 0 };
    current.total += 1;
    if (result.correct) current.correct += 1;
    out[question.nodeId] = current;
  }
  return out;
}

export function buildManualNodeStates(
  nodes: readonly { id: string; chapterId: string }[],
  chapterColors: Readonly<Record<string, ManualColor>>,
  at: string,
): Record<string, NodeStudyState> {
  const states: Record<string, NodeStudyState> = {};
  for (const node of nodes) {
    const color = chapterColors[node.chapterId] ?? 'red';
    states[node.id] = { p: MANUAL_COLORS[color].p, source: 'manual', updatedAt: at };
  }
  return states;
}
