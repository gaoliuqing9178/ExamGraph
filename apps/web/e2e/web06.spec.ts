import { expect, test, type APIRequestContext } from '@playwright/test';

const MOCK_ORIGIN = 'http://127.0.0.1:4274';

const MODE_LABELS: Record<string, string> = {
  read: '阅读',
  listen: '听',
  visual: '看图',
  practice: '练',
  recall: '回忆',
};

async function seedState(request: APIRequestContext, patch: Record<string, unknown>) {
  const response = await request.post(`${MOCK_ORIGIN}/api/v1/courses/c_1/state`, {
    data: patch,
  });
  expect(response.ok()).toBeTruthy();
  return (await response.json()) as Record<string, unknown>;
}

test.beforeEach(async ({ request }) => {
  await request.post(`${MOCK_ORIGIN}/__reset`);
});

test('WEB-06 AC1：不可达告警条出现，点击「增加每日时长」参数变化并重算', async ({ page, request }) => {
  await seedState(request, {
    target: 80,
    dailyBudget: [{ date: '2026-12-21', minutes: 60 }],
  });

  const planBodies: { params: Record<string, unknown>; state: Record<string, unknown> }[] = [];
  page.on('request', (req) => {
    if (req.url().endsWith('/api/v1/courses/c_1/plan') && req.method() === 'POST') {
      planBodies.push(JSON.parse(req.postData() ?? '{}'));
    }
  });

  await page.goto('/c/c_1/plan');
  await expect(page.getByTestId('plan-loading')).toBeHidden();
  await expect(page.getByTestId('infeasible-alert')).toBeVisible();
  await expect(page.getByTestId('expected-before')).toHaveText('40');
  await expect(page.getByTestId('expected-after')).toHaveText('70');
  await expect(page.getByTestId('expected-target')).toHaveText('80');

  await page.getByTestId('increase-budget').click();
  await expect(page.getByTestId('param-change')).toContainText('每日预算 60 → 90 分钟');
  await expect(page.getByTestId('infeasible-alert')).toBeHidden();
  await expect(page.getByTestId('expected-after')).toHaveText('100');

  const mockState = (await (await request.get(`${MOCK_ORIGIN}/__state`)).json()) as {
    states: Record<string, { dailyBudget: { date: string; minutes: number }[] }>;
  };
  expect(mockState.states['c_1']?.dailyBudget).toEqual([
    { date: '2026-12-21', minutes: 90 },
  ]);
  expect(planBodies).toHaveLength(2);
  expect(planBodies[1]?.state['dailyBudget']).toEqual([
    { date: '2026-12-21', minutes: 90 },
  ]);
  expect(planBodies[1]?.params['target']).toBe(80);
});

test('WEB-06 AC1：点击「降低目标分」把目标分 80→60 并同步参数', async ({ page, request }) => {
  await seedState(request, {
    target: 80,
    dailyBudget: [{ date: '2026-12-21', minutes: 60 }],
  });
  await page.goto('/c/c_1/plan');
  await expect(page.getByTestId('infeasible-alert')).toBeVisible();

  await page.getByTestId('lower-target').click();
  await expect(page.getByTestId('param-change')).toContainText('目标分 80 → 60');
  await expect(page.getByTestId('infeasible-alert')).toBeHidden();
  await expect(page.getByTestId('expected-target')).toHaveText('60');

  const mockState = (await (await request.get(`${MOCK_ORIGIN}/__state`)).json()) as {
    states: Record<string, { target: number; params: Record<string, unknown> }>;
  };
  expect(mockState.states['c_1']?.target).toBe(60);
  expect(mockState.states['c_1']?.params).toMatchObject({
    target: 60,
    pPost: 0.7,
    margin: 5,
  });
});

test('WEB-06 AC2：每张卡片徽章与 modes[0] 一致，自动比对不一致数 0', async ({ page, request }) => {
  await seedState(request, {
    target: 80,
    dailyBudget: [{ date: '2026-12-21', minutes: 90 }],
  });
  await page.goto('/c/c_1/plan');
  await expect(page.getByTestId('task-card')).toHaveCount(4);

  const expectedModes = ['listen', 'practice', 'visual', 'read'];
  const cards = await page.getByTestId('task-card').all();
  let mismatches = 0;
  for (let index = 0; index < cards.length; index += 1) {
    const card = cards[index];
    if (card === undefined) continue;
    const expectedMode = expectedModes[index] ?? '';
    const cardMode = await card.getAttribute('data-mode');
    const badge = card.getByTestId('mode-badge');
    const badgeMode = await badge.getAttribute('data-mode');
    const badgeText = (await badge.innerText()).trim();
    if (
      cardMode !== expectedMode ||
      badgeMode !== expectedMode ||
      !badgeText.includes(MODE_LABELS[expectedMode] ?? '')
    ) {
      mismatches += 1;
    }
  }
  expect(mismatches).toBe(0);
});

test('WEB-06 AC3：写入完成并重算，1 秒内刷新任务/横幅，锁定项保留且数值一致', async ({
  page,
  request,
}) => {
  await seedState(request, {
    target: 80,
    dailyBudget: [{ date: '2026-12-21', minutes: 90 }],
    progress: { n2: { mode: 'read' } },
  });
  const planBodies: { state: { done: string[] } }[] = [];
  page.on('request', (req) => {
    if (req.url().endsWith('/api/v1/courses/c_1/plan') && req.method() === 'POST') {
      planBodies.push(JSON.parse(req.postData() ?? '{}'));
    }
  });
  await page.goto('/c/c_1/plan');
  await expect(page.getByTestId('task-card')).toHaveCount(4);
  const lockedBefore = page.locator('[data-testid="task-card"][data-task-id="n2:core"]');
  await expect(lockedBefore).toHaveAttribute('data-locked', 'true');
  await expect(lockedBefore.getByTestId('task-minutes')).toContainText('20');

  const startedAt = Date.now();
  await page
    .locator('[data-testid="task-card"][data-task-id="n1:core"] [data-testid="complete-task"]')
    .click();
  await expect(page.getByTestId('change-banner')).toBeVisible();
  const elapsedMs = Date.now() - startedAt;
  expect(elapsedMs).toBeLessThan(1000);

  const ids = await page
    .getByTestId('task-card')
    .evaluateAll((els) => els.map((el) => el.getAttribute('data-task-id')));
  expect(ids).toEqual(['n2:core', 'n3:core', 'n_extra:core']);
  const lockedAfter = page.locator('[data-testid="task-card"][data-task-id="n2:core"]');
  await expect(lockedAfter).toHaveAttribute('data-locked', 'true');
  await expect(lockedAfter.getByTestId('task-minutes')).toContainText('20');

  const banner = page.getByTestId('change-banner');
  await expect(banner).toContainText('新增 0 项');
  await expect(banner).toContainText('顺延 0 项');
  await expect(banner).toContainText('移出 1 项');
  const details = page.getByTestId('change-details');
  await expect(details).toContainText('n1:core');
  await expect(details).toContainText('15 分钟');

  expect(planBodies.length).toBeGreaterThanOrEqual(2);
  expect(planBodies[planBodies.length - 1]?.state.done).toContain('n1');

  const mockState = (await (await request.get(`${MOCK_ORIGIN}/__state`)).json()) as {
    states: Record<string, { done: string[] }>;
  };
  expect(mockState.states['c_1']?.done).toContain('n1');

  await expect(page.getByTestId('selfcheck-prompt')).toContainText('1 分钟');
  await expect(page.getByTestId('selfcheck-prompt')).toContainText('2 道题');
  await page.getByTestId('skip-selfcheck').click();
  await expect(page.getByTestId('selfcheck-prompt')).toBeHidden();
});

test('WEB-06 AC4：音频未就绪标注灰点与提示，开始学习进入对应节点路由', async ({
  page,
  request,
}) => {
  await seedState(request, {
    target: 80,
    dailyBudget: [{ date: '2026-12-21', minutes: 90 }],
  });
  await page.goto('/c/c_1/plan');
  await expect(page.getByTestId('task-card')).toHaveCount(4);

  const n1 = page.locator('[data-testid="task-card"][data-node-id="n1"]');
  const n2 = page.locator('[data-testid="task-card"][data-node-id="n2"]');
  await expect(n1.getByTestId('audio-readiness')).toContainText('音频未就绪');
  await expect(n1.getByTestId('audio-readiness').locator('.dot')).toHaveClass(/gray-dot/);
  await expect(n2.getByTestId('audio-readiness')).toContainText('音频未就绪');
  await expect(n2.getByTestId('audio-readiness').locator('.dot')).toHaveClass(/gray-dot/);
  await expect(n1.getByTestId('start-learning')).toBeEnabled();
  await expect(n2.getByTestId('start-learning')).toBeEnabled();
  await expect(n1.getByTestId('diagram-badge')).toHaveCount(0);
  await expect(n2.getByTestId('diagram-badge')).toContainText('图表');

  await n1.getByTestId('start-learning').click();
  await expect(page).toHaveURL(/\/c\/c_1\/learn\/n1$/u);

  await page.goto('/c/c_1/plan');
  await expect(page.getByTestId('task-card')).toHaveCount(4);
  await page
    .locator('[data-testid="task-card"][data-node-id="n2"] [data-testid="start-learning"]')
    .click();
  await expect(page).toHaveURL(/\/c\/c_1\/learn\/n2$/u);
});

test('WEB-06 按天学习会话：连续同类合并仍保留每个任务节点入口', async ({ page, request }) => {
  await seedState(request, {
    target: 80,
    dailyBudget: [{ date: '2026-12-21', minutes: 90 }],
  });
  await page.goto('/c/c_1/plan');
  const session = page.getByTestId('learning-session').first();
  await expect(session).toHaveAttribute('data-merged', 'true');
  await expect(session.getByTestId('task-card')).toHaveCount(4);
  const hrefs = await session
    .getByTestId('start-learning')
    .evaluateAll((els) => els.map((el) => el.getAttribute('href')));
  expect(hrefs).toEqual([
    '/c/c_1/learn/n1',
    '/c/c_1/learn/n2',
    '/c/c_1/learn/n3',
    '/c/c_1/learn/n_extra',
  ]);
});
