import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import type { CourseGraph } from '@examgraph/schema';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';

import type { ApiClient, QuizQuestionProjection } from '../api/client.js';
import { setApiClient } from '../api/client.js';
import { createFakeApi, emptyCourseGraph } from '../testing/fake-api.js';
import Quiz from './Quiz.vue';

const mounted: VueWrapper[] = [];

afterEach(() => {
  while (mounted.length > 0) mounted.pop()?.unmount();
});

function makeGraph(): CourseGraph {
  const base = emptyCourseGraph('c_1');
  const chapter = (id: string, title: string, order: number) => ({ id, title, order });
  const node = (id: string, chapterId: string, title: string) => ({
    id,
    chapterId,
    title,
    summary: '',
    nodeType: 'concept' as const,
    difficulty: 1 as const,
    pageSpan: { docId: 'd_1', from: 1, to: 1 },
    minutes: 15,
    weight: { value: 25, confidence: 0.8, shares: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 } },
    evidence: [{ docId: 'd_1', page: 1, blocks: ['b1'] }],
    terms: [],
  });
  return {
    ...base,
    chapters: [chapter('ch1', '第一章 基础', 0), chapter('ch2', '第二章 进阶', 1), chapter('ch3', '第三章 综合', 2)],
    nodes: [
      node('n1', 'ch1', '节点一'),
      node('n2', 'ch2', '节点二'),
      node('n3', 'ch3', '节点三'),
      node('n_extra', 'ch3', '节点四（未被微测）'),
    ],
    edges: [
      {
        id: 'e1',
        source: 'n2',
        target: 'n3',
        type: 'hard',
        confidence: 0.9,
        why: '',
        evidence: [{ docId: 'd_1', page: 1, blocks: ['b1'] }],
        origin: 'golden',
      },
    ],
    signalSummary: { examCount: 0, hasScope: false, hasHomework: false, overallConfidence: 'low' },
  };
}

function q(
  id: string,
  chapterId: string,
  nodeId: string,
  qtype: QuizQuestionProjection['qtype'] = 'single_choice',
): QuizQuestionProjection {
  const base = {
    id,
    courseId: 'c_1',
    chapterId,
    nodeId,
    qtype,
    stem: `题干 ${id}`,
    evidence: [{ docId: 'd_1', page: 1, blocks: ['b1'] }],
    trustTier: 'human_verified' as const,
    usage: 'diagnostic' as const,
  };
  if (qtype === 'single_choice') {
    return {
      ...base,
      options: [
        { key: 'A', text: '选项 A' },
        { key: 'B', text: '选项 B' },
      ],
    };
  }
  return base;
}

function makeQuestions(): QuizQuestionProjection[] {
  return [
    q('q1', 'ch1', 'n1', 'single_choice'),
    q('q2', 'ch1', 'n1', 'true_false'),
    q('q3', 'ch1', 'n1', 'numeric_fill'),
    q('q4', 'ch2', 'n2'),
    q('q5', 'ch2', 'n2'),
    q('q6', 'ch2', 'n2'),
    q('q7', 'ch3', 'n3'),
    q('q8', 'ch3', 'n3'),
    q('q9', 'ch3', 'n3'),
  ];
}

const CORRECT: Record<string, boolean> = {
  q1: true,
  q2: true,
  q3: false,
  q4: false,
  q5: false,
  q6: false,
  q7: true,
  q8: true,
  q9: true,
};

async function mountQuiz(api: ApiClient): Promise<VueWrapper> {
  setApiClient(api);
  const pinia = createPinia();
  setActivePinia(pinia);
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/c/:id/quiz', name: 'quiz', component: Quiz },
      { path: '/c/:id/plan', name: 'plan', component: { template: '<div />' } },
    ],
  });
  await router.push('/c/c_1/quiz');
  await router.isReady();
  const wrapper = mount(Quiz, { global: { plugins: [pinia, router] } });
  mounted.push(wrapper);
  await flushPromises();
  return wrapper;
}

function questionCard(wrapper: VueWrapper, id: string): ReturnType<VueWrapper['get']> {
  return wrapper.get(`[data-testid="quiz-question"][data-question-id="${id}"]`);
}

async function answerSingleChoice(wrapper: VueWrapper, id: string, key = 'A'): Promise<void> {
  await questionCard(wrapper, id).get(`[data-testid="option-${id}-${key}"]`).setValue(true);
}

async function answerTrueFalse(wrapper: VueWrapper, id: string, value: 'true' | 'false'): Promise<void> {
  await questionCard(wrapper, id).get(`[data-testid="option-${id}-${value}"]`).setValue(true);
}

async function answerNumeric(wrapper: VueWrapper, id: string, value: string): Promise<void> {
  await questionCard(wrapper, id).get(`[data-testid="numeric-input-${id}"]`).setValue(value);
}

describe('Quiz（WEB-05）', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('AC1：按章分组每章 3 题、一次一屏、进度条与剩余题数，提交后经 ENGINE-08 写入掌握度', async () => {
    const gradeCalls: { itemId: string; answer: string }[] = [];
    const grade = vi.fn(async (itemId: string, answer: string) => {
      gradeCalls.push({ itemId, answer });
      return { correct: CORRECT[itemId] ?? false, explanation: `解析-${itemId}` };
    });
    const saveState = vi.fn(async (_courseId: string, patch: unknown) => patch);
    const getQuiz = vi.fn(async () => makeQuestions());
    const api = createFakeApi({
      getGraph: vi.fn(async () => makeGraph()) as unknown as ApiClient['getGraph'],
      getQuiz: getQuiz as unknown as ApiClient['getQuiz'],
      grade: grade as unknown as ApiClient['grade'],
      saveState: saveState as unknown as ApiClient['saveState'],
    });
    const wrapper = await mountQuiz(api);

    expect(api.getGraph).toHaveBeenCalledWith('c_1');
    expect(getQuiz).toHaveBeenCalledWith('c_1', { usage: 'diagnostic' });
    expect(wrapper.get('[data-testid="route-view"]').attributes('data-route')).toBe('quiz');
    const params = JSON.parse(wrapper.get('[data-testid="route-params"]').text()) as Record<string, unknown>;
    expect(params['id']).toBe('c_1');

    const groups = wrapper.findAll('[data-testid="chapter-group"]');
    expect(groups).toHaveLength(3);
    expect(groups.map((g) => g.attributes('data-question-count'))).toEqual(['3', '3', '3']);
    expect(groups[0]?.text()).toContain('第一章');
    expect(groups[0]?.text()).toContain('3 题');

    expect(wrapper.get('[data-testid="quiz-progress"]').attributes('aria-valuenow')).toBe('0');
    expect(wrapper.get('[data-testid="quiz-progress"]').attributes('aria-valuemax')).toBe('9');
    expect(wrapper.get('[data-testid="remaining-count"]').text()).toContain('9');
    expect(wrapper.get('[data-testid="quiz-timer"]').text()).toMatch(/^\d{2}:\d{2}$/u);

    // 一次一屏：只渲染当前章节的 3 道题
    expect(wrapper.findAll('[data-testid="quiz-question"]')).toHaveLength(3);
    expect(wrapper.get('[data-testid="current-chapter-title"]').text()).toContain('第一章');
    expect(wrapper.get('[data-testid="submit-chapter"]').attributes('disabled')).toBeDefined();

    await answerSingleChoice(wrapper, 'q1', 'A');
    await answerTrueFalse(wrapper, 'q2', 'true');
    await answerNumeric(wrapper, 'q3', '42');
    expect(wrapper.get('[data-testid="submit-chapter"]').attributes('disabled')).toBeUndefined();
    await wrapper.get('[data-testid="submit-chapter"]').trigger('click');
    await flushPromises();

    expect(gradeCalls).toEqual([
      { itemId: 'q1', answer: 'A' },
      { itemId: 'q2', answer: 'true' },
      { itemId: 'q3', answer: '42' },
    ]);
    expect(wrapper.get('[data-testid="quiz-progress"]').attributes('aria-valuenow')).toBe('3');
    expect(wrapper.get('[data-testid="remaining-count"]').text()).toContain('6');
    expect(questionCard(wrapper, 'q1').text()).toContain('回答正确');
    expect(questionCard(wrapper, 'q3').text()).toContain('回答错误');
    expect(questionCard(wrapper, 'q3').text()).toContain('解析-q3');

    await wrapper.get('[data-testid="next-chapter"]').trigger('click');
    await flushPromises();
    expect(wrapper.get('[data-testid="current-chapter-title"]').text()).toContain('第二章');
    expect(wrapper.findAll('[data-testid="quiz-question"]').map((el) => el.attributes('data-question-id'))).toEqual([
      'q4',
      'q5',
      'q6',
    ]);
    for (const id of ['q4', 'q5', 'q6']) await answerSingleChoice(wrapper, id, 'B');
    await wrapper.get('[data-testid="submit-chapter"]').trigger('click');
    await flushPromises();
    await wrapper.get('[data-testid="next-chapter"]').trigger('click');
    await flushPromises();
    expect(wrapper.get('[data-testid="current-chapter-title"]').text()).toContain('第三章');
    for (const id of ['q7', 'q8', 'q9']) await answerSingleChoice(wrapper, id, 'A');
    await wrapper.get('[data-testid="submit-chapter"]').trigger('click');
    await flushPromises();
    expect(grade).toHaveBeenCalledTimes(9);
    expect(wrapper.get('[data-testid="quiz-progress"]').attributes('aria-valuenow')).toBe('9');
    expect(wrapper.get('[data-testid="remaining-count"]').text()).toContain('0');

    await wrapper.get('[data-testid="finish-quiz"]').trigger('click');
    await flushPromises();

    expect(saveState).toHaveBeenCalledTimes(1);
    const [courseId, patch] = saveState.mock.calls[0] as [string, { nodeStates: Record<string, { p: number; source: string }> }];
    expect(courseId).toBe('c_1');
    const states = patch.nodeStates;
    expect(states['n1']?.source).toBe('quiz');
    expect(states['n1']?.p).toBeCloseTo(0.52, 10);
    expect(states['n2']?.source).toBe('quiz');
    expect(states['n2']?.p).toBeCloseTo(0.12, 10);
    // 硬先修上限：n3 ≤ n2 + 0.25 = 0.37
    expect(states['n3']?.source).toBe('quiz');
    expect(states['n3']?.p).toBeCloseTo(0.37, 10);
    // 未测节点按同章已测均值插值：0.5*0.72 + 0.5*0.30 = 0.51
    expect(states['n_extra']?.source).toBe('default');
    expect(states['n_extra']?.p).toBeCloseTo(0.51, 10);
    expect(wrapper.get('[data-testid="quiz-complete"]').text()).toContain('微测完成');
    expect(wrapper.get('[data-testid="quiz-elapsed"]').text()).toMatch(/\d{2}:\d{2}/u);
  });

  it('AC2：跳过路径手动选红/黄/绿写入 source=manual 的 0.15/0.55/0.90', async () => {
    const grade = vi.fn();
    const saveState = vi.fn(async () => ({ nodeStates: {} }));
    const api = createFakeApi({
      getGraph: vi.fn(async () => makeGraph()) as unknown as ApiClient['getGraph'],
      getQuiz: vi.fn(async () => makeQuestions()) as unknown as ApiClient['getQuiz'],
      grade: grade as unknown as ApiClient['grade'],
      saveState: saveState as unknown as ApiClient['saveState'],
    });
    const wrapper = await mountQuiz(api);

    await wrapper.get('[data-testid="skip-quiz"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="manual-panel"]').exists()).toBe(true);
    expect(wrapper.findAll('[data-testid="manual-chapter"]')).toHaveLength(3);

    // 快捷设置为全黄后，再逐章改为红 / 黄 / 绿
    await wrapper.get('[data-testid="manual-set-all-yellow"]').trigger('click');
    expect(
      (wrapper.get('[data-testid="manual-color-ch1-yellow"]').element as HTMLInputElement).checked,
    ).toBe(true);
    await wrapper.get('[data-testid="manual-color-ch1-red"]').setValue(true);
    await wrapper.get('[data-testid="manual-color-ch2-yellow"]').setValue(true);
    await wrapper.get('[data-testid="manual-color-ch3-green"]').setValue(true);
    await wrapper.get('[data-testid="manual-confirm"]').trigger('click');
    await flushPromises();

    expect(grade).not.toHaveBeenCalled();
    expect(saveState).toHaveBeenCalledTimes(1);
    const [courseId, patch] = saveState.mock.calls[0] as unknown as [
      string,
      { nodeStates: Record<string, { p: number; source: string }> },
    ];
    expect(courseId).toBe('c_1');
    expect(patch.nodeStates).toMatchObject({
      n1: { p: 0.15, source: 'manual' },
      n2: { p: 0.55, source: 'manual' },
      n3: { p: 0.9, source: 'manual' },
      n_extra: { p: 0.9, source: 'manual' },
    });
    expect(wrapper.get('[data-testid="manual-saved"]').text()).toContain('source=manual');
  });

  it('AC3：答前不渲染答案/解析/容差；提交 /grade 后才显示判分与解析', async () => {
    const questions = makeQuestions();
    const getQuiz = vi.fn(async () => questions);
    const grade = vi.fn(async (itemId: string) => ({
      correct: true,
      explanation: `解析-${itemId}`,
    }));
    const api = createFakeApi({
      getGraph: vi.fn(async () => makeGraph()) as unknown as ApiClient['getGraph'],
      getQuiz: getQuiz as unknown as ApiClient['getQuiz'],
      grade: grade as unknown as ApiClient['grade'],
    });
    const wrapper = await mountQuiz(api);

    const before = wrapper.text();
    expect(before).not.toContain('解析-q1');
    expect(before).not.toContain('answerKey');
    expect(before).not.toContain('numericTolerance');
    expect(before).not.toContain('explanation');
    expect(getQuiz).toHaveBeenCalledWith('c_1', { usage: 'diagnostic' });
    expect(grade).not.toHaveBeenCalled();

    await answerNumeric(wrapper, 'q3', '3.5');
    await answerSingleChoice(wrapper, 'q1', 'A');
    await answerTrueFalse(wrapper, 'q2', 'false');
    await wrapper.get('[data-testid="submit-chapter"]').trigger('click');
    await flushPromises();
    expect(grade).toHaveBeenCalledWith('q3', '3.5');
    expect(wrapper.text()).toContain('解析-q3');
  });

  it('无诊断题时展示说明并进入手动初始化', async () => {
    const saveState = vi.fn(async () => ({ nodeStates: {} }));
    const api = createFakeApi({
      getGraph: vi.fn(async () => makeGraph()) as unknown as ApiClient['getGraph'],
      getQuiz: vi.fn(async () => []) as unknown as ApiClient['getQuiz'],
      saveState: saveState as unknown as ApiClient['saveState'],
    });
    const wrapper = await mountQuiz(api);
    expect(wrapper.get('[data-testid="quiz-empty"]').text()).toContain('手动初始化');
    expect(wrapper.find('[data-testid="manual-panel"]').exists()).toBe(true);
    await wrapper.get('[data-testid="manual-confirm"]').trigger('click');
    await flushPromises();
    expect(saveState).toHaveBeenCalledTimes(1);
  });

  it('抽样章数少于全课有节点章数时显示「本次抽样 N 章」提示', async () => {
    const graph = makeGraph();
    const extendedGraph = {
      ...graph,
      chapters: [...graph.chapters, { id: 'ch4', title: '第四章', order: 3 }],
      nodes: [
        ...graph.nodes,
        { ...graph.nodes[0]!, id: 'n_ch4', chapterId: 'ch4', title: '第四章节点' },
      ],
    };
    const api = createFakeApi({
      getGraph: vi.fn(async () => extendedGraph) as unknown as ApiClient['getGraph'],
      getQuiz: vi.fn(async () => makeQuestions()) as unknown as ApiClient['getQuiz'],
    });
    const wrapper = await mountQuiz(api);
    expect(wrapper.get('[data-testid="diagnostic-sample-notice"]').text()).toContain('本次抽样 3 章');
    expect(wrapper.get('[data-testid="diagnostic-sample-notice"]').text()).toContain('共 9 道客观题');
    expect(wrapper.get('[data-testid="diagnostic-sample-notice"]').text()).toContain('未覆盖全部 4 章');
  });
});
