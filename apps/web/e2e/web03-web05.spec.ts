import { expect, test } from '@playwright/test';

const MOCK_ORIGIN = 'http://127.0.0.1:4274';

test.beforeEach(async ({ request }) => {
  await request.post(`${MOCK_ORIGIN}/__reset`);
});

test('WEB-03 AC1–AC3：阶段/节点去重/最终图谱对齐/用量/资产/游标，刷新后全量重放恢复', async ({
  page,
}) => {
  await page.goto('/c/c_1/import/job_web03');
  await expect(page.getByTestId('graph-aligned')).toBeVisible();
  await expect(page.getByTestId('stage-item')).toHaveCount(12);
  await expect(page.getByTestId('stage-item').last()).toHaveAttribute('data-state', 'completed');
  await expect(page.getByTestId('sse-status')).toHaveText('已完成');
  await expect(page.getByTestId('last-cursor')).toHaveText('9');

  // AC1：预览按 ID 去重，done 后按最终 CourseGraph 对齐（n1_dup 被 S5 去重合并）
  const ids = await page
    .getByTestId('node-item')
    .evaluateAll((els) => els.map((el) => el.getAttribute('data-node-id')));
  expect(ids).toEqual(['n1', 'n2', 'n3', 'n_extra']);

  // AC3：checkpoint 的 Token 与 done 的最终 Token/字符用量、预算百分比
  await expect(page.getByTestId('usage-tokens')).toHaveText('412000');
  await expect(page.getByTestId('usage-token-percent')).toContainText('8.24%');
  await expect(page.getByTestId('usage-chars')).toHaveText('88000');
  await expect(page.getByTestId('usage-char-percent')).toContainText('44.00%');
  await expect(page.getByTestId('usage-token-bar')).toHaveAttribute('aria-valuenow', '8.24');
  await expect(page.getByTestId('usage-char-bar')).toHaveAttribute('aria-valuenow', '44');

  // 资产事件点亮
  await expect(page.getByTestId('asset-item')).toHaveCount(2);
  await expect(page.getByTestId('asset-item').first()).toHaveAttribute('data-status', 'ready');
  await expect(page.getByTestId('asset-item').last()).toHaveAttribute('data-status', 'failed');

  // AC2：刷新清空页面内存后从 seq 0 全量重放，恢复阶段、节点与最新游标且不重复累加
  await page.reload();
  await expect(page.getByTestId('graph-aligned')).toBeVisible();
  await expect(page.getByTestId('last-cursor')).toHaveText('9');
  const reloadedIds = await page
    .getByTestId('node-item')
    .evaluateAll((els) => els.map((el) => el.getAttribute('data-node-id')));
  expect(reloadedIds).toEqual(['n1', 'n2', 'n3', 'n_extra']);
  await expect(page.getByTestId('usage-tokens')).toHaveText('412000');
  await expect(page.getByTestId('usage-chars')).toHaveText('88000');
  await expect(page.getByTestId('stage-item').last()).toHaveAttribute('data-state', 'completed');
});

test('WEB-05 AC1/AC3：按章分组 3×3 题、一次一屏、进度/剩余题数、服务端判分后初始化掌握度', async ({
  page,
  request,
}) => {
  const quizPayload = (await (
    await request.get(`${MOCK_ORIGIN}/api/v1/courses/c_1/quiz?usage=diagnostic`)
  ).json()) as Record<string, unknown>[];
  expect(quizPayload).toHaveLength(9);
  for (const item of quizPayload) {
    expect(item).not.toHaveProperty('answerKey');
    expect(item).not.toHaveProperty('explanation');
    expect(item).not.toHaveProperty('numericTolerance');
  }

  const gradeRequests: string[] = [];
  page.on('request', (req) => {
    if (req.url().endsWith('/api/v1/grade')) gradeRequests.push(req.postData() ?? '');
  });

  await page.goto('/c/c_1/quiz');
  await expect(page.getByTestId('chapter-group')).toHaveCount(3);
  for (const group of await page.getByTestId('chapter-group').all()) {
    await expect(group).toHaveAttribute('data-question-count', '3');
  }
  await expect(page.getByTestId('quiz-progress')).toHaveAttribute('aria-valuenow', '0');
  await expect(page.getByTestId('quiz-progress')).toHaveAttribute('aria-valuemax', '9');
  await expect(page.getByTestId('remaining-count')).toContainText('9');
  await expect(page.getByTestId('quiz-timer')).toHaveText(/^\d{2}:\d{2}$/u);
  await expect(page.getByTestId('current-chapter-title')).toContainText('第一章');
  await expect(page.getByTestId('quiz-question')).toHaveCount(3);

  const bodyBefore = await page.locator('body').innerText();
  expect(bodyBefore).not.toContain('解析-q1');
  expect(gradeRequests).toHaveLength(0);

  await page.getByTestId('option-q1-A').check();
  await page.getByTestId('option-q2-true').check();
  await page.getByTestId('numeric-input-q3').fill('42');
  await page.getByTestId('submit-chapter').click();
  await expect(page.getByTestId('grade-explanation').first()).toContainText('解析-');
  await expect(page.getByTestId('grade-result')).toHaveCount(3);
  expect(gradeRequests).toHaveLength(3);
  await expect(page.getByTestId('quiz-progress')).toHaveAttribute('aria-valuenow', '3');
  await expect(page.getByTestId('remaining-count')).toContainText('6');

  await page.getByTestId('next-chapter').click();
  await expect(page.getByTestId('current-chapter-title')).toContainText('第二章');
  for (const id of ['q4', 'q5', 'q6']) await page.getByTestId(`option-${id}-A`).check();
  await page.getByTestId('submit-chapter').click();
  await expect(page.getByTestId('remaining-count')).toContainText('3');
  await page.getByTestId('next-chapter').click();
  await expect(page.getByTestId('current-chapter-title')).toContainText('第三章');
  for (const id of ['q7', 'q8', 'q9']) await page.getByTestId(`option-${id}-A`).check();
  await page.getByTestId('submit-chapter').click();
  await expect(page.getByTestId('remaining-count')).toContainText('0');
  expect(gradeRequests).toHaveLength(9);
  await page.getByTestId('finish-quiz').click();
  await expect(page.getByTestId('quiz-complete')).toBeVisible();
  await expect(page.getByTestId('quiz-elapsed')).toHaveText(/^\d{2}:\d{2}$/u);

  const mockState = (await (await request.get(`${MOCK_ORIGIN}/__state`)).json()) as {
    states: Record<string, { nodeStates: Record<string, { p: number; source: string }> }>;
  };
  const nodeStates = mockState.states['c_1']?.nodeStates ?? {};
  expect(nodeStates['n1']?.source).toBe('quiz');
  expect(nodeStates['n1']?.p).toBeCloseTo(0.52, 10);
  expect(nodeStates['n2']?.source).toBe('quiz');
  expect(nodeStates['n2']?.p).toBeCloseTo(0.12, 10);
  expect(nodeStates['n3']?.source).toBe('quiz');
  expect(nodeStates['n3']?.p).toBeCloseTo(0.37, 10);
  expect(nodeStates['n_extra']?.source).toBe('default');
  expect(nodeStates['n_extra']?.p).toBeCloseTo(0.51, 10);
});

test('WEB-05 AC2：跳过微测手动选红/黄/绿写入 source=manual 的 0.15/0.55/0.90', async ({
  page,
  request,
}) => {
  let gradeCalls = 0;
  page.on('request', (req) => {
    if (req.url().endsWith('/api/v1/grade')) gradeCalls += 1;
  });
  await page.goto('/c/c_1/quiz');
  await page.getByTestId('skip-quiz').click();
  await expect(page.getByTestId('manual-panel')).toBeVisible();
  await expect(page.getByTestId('manual-chapter')).toHaveCount(3);
  await page.getByTestId('manual-color-ch1-red').check();
  await page.getByTestId('manual-color-ch2-yellow').check();
  await page.getByTestId('manual-color-ch3-green').check();
  await page.getByTestId('manual-confirm').click();
  await expect(page.getByTestId('manual-saved')).toBeVisible();
  expect(gradeCalls).toBe(0);

  const mockState = (await (await request.get(`${MOCK_ORIGIN}/__state`)).json()) as {
    states: Record<string, { nodeStates: Record<string, { p: number; source: string }> }>;
  };
  const nodeStates = mockState.states['c_1']?.nodeStates ?? {};
  expect(nodeStates['n1']).toMatchObject({ p: 0.15, source: 'manual' });
  expect(nodeStates['n2']).toMatchObject({ p: 0.55, source: 'manual' });
  expect(nodeStates['n3']).toMatchObject({ p: 0.9, source: 'manual' });
  expect(nodeStates['n_extra']).toMatchObject({ p: 0.9, source: 'manual' });
});
