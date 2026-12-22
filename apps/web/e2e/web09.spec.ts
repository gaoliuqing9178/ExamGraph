import { expect, test } from '@playwright/test';

test.beforeEach(async ({ request }) => {
  await request.post('http://127.0.0.1:4274/__reset');
});

test('WEB-09 AC1/AC2/AC3：三题型各答对错一次、/grade 仅含 itemId+answer、随堂 clamp 更新并保留 done', async ({
  page,
  request,
}) => {
  // 预置 n_prac 已完成且 p=0.6
  await request.post('http://127.0.0.1:4274/api/v1/courses/c_learn/state', {
    data: {
      done: ['n_prac'],
      nodeStates: {
        n_prac: { p: 0.6, source: 'completed', updatedAt: '2026-12-22T00:00:00.000Z' },
      },
    },
  });

  const gradeBodies: Record<string, unknown>[] = [];
  const practiceEvents: unknown[] = [];
  page.on('request', (req) => {
    if (req.url().endsWith('/api/v1/grade') && req.method() === 'POST') {
      gradeBodies.push(JSON.parse(req.postData() ?? '{}') as Record<string, unknown>);
    }
    if (req.url().endsWith('/api/v1/courses/c_learn/events') && req.method() === 'POST') {
      const body = JSON.parse(req.postData() ?? '[]') as { action?: string }[];
      for (const ev of body) {
        if (ev.action === 'practice') practiceEvents.push(ev);
      }
    }
  });

  await page.goto('/c/c_learn/learn/n_prac');
  await expect(page.getByTestId('learn-content')).toHaveAttribute('data-active-view', 'practice');
  await expect(page.getByTestId('open-selfcheck-section')).toContainText('不判分');

  // 第一轮：li1 对(B)、li2 错(false)、li3 对(62) → accuracy = 2/3, nextP = 0.7*0.6 + 0.3*(2/3) = 0.62
  await page.getByTestId('practice-option-li1-B').check();
  await page.getByTestId('practice-submit-li1').click();
  await expect(page.getByTestId('practice-result-li1')).toHaveAttribute('data-correct', 'true');

  await page.getByTestId('practice-option-li2-false').check();
  await page.getByTestId('practice-submit-li2').click();
  await expect(page.getByTestId('practice-result-li2')).toHaveAttribute('data-correct', 'false');

  await page.getByTestId('practice-numeric-li3').fill('62');
  await page.getByTestId('practice-submit-li3').click();
  await expect(page.getByTestId('practice-result-li3')).toHaveAttribute('data-correct', 'true');

  await expect(page.getByTestId('inline-mastery-summary')).toBeVisible();
  const updatedP = Number(
    await page.getByTestId('inline-mastery-summary').getAttribute('data-updated-p'),
  );
  expect(updatedP).toBeCloseTo(0.62, 10);

  // 重做本组：补齐三种题型的另一半（li1 错、li2 对、li3 错）
  await page.getByTestId('inline-redo').click();
  await page.getByTestId('practice-option-li1-A').check();
  await page.getByTestId('practice-submit-li1').click();
  await expect(page.getByTestId('practice-result-li1')).toHaveAttribute('data-correct', 'false');

  await page.getByTestId('practice-option-li2-true').check();
  await page.getByTestId('practice-submit-li2').click();
  await expect(page.getByTestId('practice-result-li2')).toHaveAttribute('data-correct', 'true');

  await page.getByTestId('practice-numeric-li3').fill('100');
  await page.getByTestId('practice-submit-li3').click();
  await expect(page.getByTestId('practice-result-li3')).toHaveAttribute('data-correct', 'false');

  // AC2：全部 6 次判分请求体严格只有 itemId 与 answer
  expect(gradeBodies).toHaveLength(6);
  for (const body of gradeBodies) {
    expect(Object.keys(body).sort()).toEqual(['answer', 'itemId']);
  }
  await expect.poll(() => practiceEvents.length).toBeGreaterThanOrEqual(2);

  // AC3：服务端保留 done=['n_prac'] 且 p 等于 0.7 * 0.62 + 0.3 * (1/3)
  const stateRes = await request.get('http://127.0.0.1:4274/api/v1/courses/c_learn/state');
  const stateJson = (await stateRes.json()) as {
    done: string[];
    nodeStates: Record<string, { p: number }>;
  };
  expect(stateJson.done).toContain('n_prac');
  expect(stateJson.nodeStates['n_prac']?.p).toBeCloseTo(0.7 * 0.62 + 0.3 * (1 / 3), 10);

  // 触及 0.95 上限 + 自检失败移出 done 并重排
  await request.post('http://127.0.0.1:4274/api/v1/courses/c_learn/state', {
    data: {
      nodeStates: {
        n_prac: { p: 0.98, source: 'completed', updatedAt: '2026-12-22T01:00:00.000Z' },
      },
    },
  });
  await page.reload();
  await page.getByTestId('practice-option-li1-B').check();
  await page.getByTestId('practice-submit-li1').click();
  await page.getByTestId('practice-option-li2-true').check();
  await page.getByTestId('practice-submit-li2').click();
  await page.getByTestId('practice-numeric-li3').fill('62');
  await page.getByTestId('practice-submit-li3').click();
  await expect(page.getByTestId('inline-mastery-summary')).toHaveAttribute('data-updated-p', '0.95');

  // 自检失败 → done 移除、p <= 0.50
  await page.getByTestId('practice-option-ls1-false').check();
  await page.getByTestId('practice-submit-ls1').click();
  await expect(page.getByTestId('selfcheck-summary')).toContainText('已移出已完成并触发重排');
  const afterFail = await request.get('http://127.0.0.1:4274/api/v1/courses/c_learn/state');
  const failJson = (await afterFail.json()) as {
    done: string[];
    nodeStates: Record<string, { p: number }>;
  };
  expect(failJson.done).not.toContain('n_prac');
  expect(failJson.nodeStates['n_prac']?.p).toBe(0.5);
});
