import { describe, expect, it } from 'vitest';

import type { QuizQuestionProjection } from '../api/client.js';
import {
  MANUAL_COLORS,
  aggregateNodeResults,
  buildManualNodeStates,
  groupQuizByChapter,
} from './quiz.js';

function question(id: string, chapterId: string, nodeId = `n_${chapterId}`): QuizQuestionProjection {
  return {
    id,
    courseId: 'c_1',
    chapterId,
    nodeId,
    qtype: 'single_choice',
    stem: `题目 ${id}`,
    options: [
      { key: 'A', text: '甲' },
      { key: 'B', text: '乙' },
    ],
    evidence: [{ docId: 'd_1', page: 1, blocks: ['b1'] }],
    trustTier: 'human_verified',
    usage: 'diagnostic',
  };
}

describe('微测辅助（WEB-05）', () => {
  it('按图谱章节顺序分组，并保留未出现在图谱中的章节', () => {
    const groups = groupQuizByChapter(
      [question('q3', 'ch2'), question('q1', 'ch1'), question('q2', 'ch1'), question('q9', 'chX')],
      [
        { id: 'ch2', title: '第二章', order: 1 },
        { id: 'ch1', title: '第一章', order: 0 },
      ],
    );
    expect(groups.map((g) => g.chapterId)).toEqual(['ch1', 'ch2', 'chX']);
    expect(groups[0]).toMatchObject({ chapterTitle: '第一章' });
    expect(groups[0]?.questions.map((q) => q.id)).toEqual(['q1', 'q2']);
    expect(groups[2]).toMatchObject({ chapterTitle: 'chX' });
  });

  it('按 nodeId 汇总答对/总题数（仅统计有结果题）', () => {
    const items = [
      question('q1', 'ch1', 'n1'),
      question('q2', 'ch1', 'n1'),
      question('q3', 'ch2', 'n2'),
      question('q4', 'ch2', 'n2'),
    ];
    const result = aggregateNodeResults(items, {
      q1: { correct: true },
      q2: { correct: false },
      q3: { correct: true },
    });
    expect(result).toEqual({
      n1: { correct: 1, total: 2 },
      n2: { correct: 1, total: 1 },
    });
  });

  it('手动颜色映射 0.15 / 0.55 / 0.90，写入 source=manual 且不受硬先修上限影响', () => {
    expect(MANUAL_COLORS.red.p).toBe(0.15);
    expect(MANUAL_COLORS.yellow.p).toBe(0.55);
    expect(MANUAL_COLORS.green.p).toBe(0.9);
    const states = buildManualNodeStates(
      [
        { id: 'n1', chapterId: 'ch1' },
        { id: 'n2', chapterId: 'ch2' },
        { id: 'n3', chapterId: 'ch3' },
      ],
      { ch1: 'red', ch2: 'yellow', ch3: 'green' },
      '2026-12-18T00:00:00.000Z',
    );
    expect(states).toEqual({
      n1: { p: 0.15, source: 'manual', updatedAt: '2026-12-18T00:00:00.000Z' },
      n2: { p: 0.55, source: 'manual', updatedAt: '2026-12-18T00:00:00.000Z' },
      n3: { p: 0.9, source: 'manual', updatedAt: '2026-12-18T00:00:00.000Z' },
    });
  });
});
