import { expect, test, type APIRequestContext } from '@playwright/test';

const MOCK_ORIGIN = 'http://127.0.0.1:4274';

async function seedState(request: APIRequestContext, patch: Record<string, unknown>) {
  const response = await request.post(`${MOCK_ORIGIN}/api/v1/courses/c_1/state`, {
    data: patch,
  });
  expect(response.ok()).toBeTruthy();
  return (await response.json()) as Record<string, unknown>;
}

async function getState(request: APIRequestContext) {
  const response = await request.get(`${MOCK_ORIGIN}/api/v1/courses/c_1/state`);
  expect(response.ok()).toBeTruthy();
  return (await response.json()) as Record<string, unknown>;
}

test.beforeEach(async ({ request }) => {
  await request.post(`${MOCK_ORIGIN}/__reset`);
});

test('WEB-14 AC1：dry-run 预览的耗时增量、被挤出任务与分差与确认后实际一致', async ({
  page,
  request,
}) => {
  await seedState(request, {
    target: 80,
    dailyBudget: [{ date: '2026-12-21', minutes: 45 }],
  });

  const dryRunBodies: Record<string, unknown>[] = [];
  page.on('request', (req) => {
    if (req.url().endsWith('/api/v1/courses/c_1/plan/dry-run') && req.method() === 'POST') {
      dryRunBodies.push(JSON.parse(req.postData() ?? '{}'));
    }
  });

  await page.goto('/c/c_1/list');
  await expect(page.getByTestId('tier-loading')).toBeHidden();
  await expect(page.getByTestId('tier-tab')).toHaveCount(3);
  await expect(page.getByTestId('tier-tab').nth(0)).toContainText('主线（含保底）');
  await expect(page.getByTestId('tier-item')).toHaveCount(2);

  await page.locator('[data-testid="tier-tab"][data-tier="sprint"]').click();
  const sprintItem = page.locator('[data-testid="tier-item"][data-node-id="n3"]');
  await expect(sprintItem).toBeVisible();
  await expect(sprintItem.getByTestId('tier-basis')).not.toBeEmpty();
  await expect(sprintItem.getByTestId('tier-confidence')).not.toBeEmpty();
  await expect(sprintItem.getByTestId('tier-risk')).not.toBeEmpty();

  await sprintItem.getByTestId('include-item').click();
  await expect(page.getByTestId('include-modal')).toBeVisible();
  expect(dryRunBodies).toHaveLength(1);
  expect(
    (dryRunBodies[0]?.['edit'] as { forcedInclude?: string[] } | undefined)?.forcedInclude,
  ).toEqual(['n3']);

  const preview = {
    minutes: (await page.getByTestId('preview-minutes').innerText()).trim(),
    gap: (await page.getByTestId('preview-gap').innerText()).trim(),
    displaced: (await page.getByTestId('preview-displaced').innerText()).trim(),
    delta: (await page.getByTestId('preview-score-delta').innerText()).trim(),
  };
  expect(preview.minutes).toContain('+5');
  expect(preview.displaced).toContain('路由表');
  expect(preview.displaced).toContain('-5');
  expect(preview.gap).toContain('10');
  expect(preview.delta).toBe('0 分');

  await page.getByTestId('confirm-include').click();
  await expect(page.getByTestId('include-modal')).toBeHidden();
  await expect(page.getByTestId('include-result')).toBeVisible();

  const actual = {
    minutes: (await page.getByTestId('result-minutes').innerText()).trim(),
    gap: (await page.getByTestId('result-gap').innerText()).trim(),
    displaced: (await page.getByTestId('result-displaced').innerText()).trim(),
    delta: (await page.getByTestId('result-score-delta').innerText()).trim(),
  };
  expect(actual).toEqual(preview);

  const persisted = (await getState(request)) as {
    edits?: { forcedInclude?: string[] };
  };
  expect(persisted.edits?.forcedInclude).toEqual(['n3']);
  await expect(page.locator('[data-testid="tier-tab"][data-tier="main"]')).toHaveClass(/active/u);
  await expect(page.locator('[data-testid="tier-item"][data-node-id="n3"]')).toHaveCount(1);
  await expect(page.locator('[data-testid="tier-item"][data-node-id="n1"]')).toHaveCount(1);
});

test('WEB-14 AC2：取消纳入不改变已有用户状态或计划', async ({ page, request }) => {
  await seedState(request, {
    target: 80,
    dailyBudget: [{ date: '2026-12-21', minutes: 45 }],
    edits: { forcedInclude: ['n1'] },
  });
  const before = await getState(request);

  await page.goto('/c/c_1/list');
  await expect(page.getByTestId('tier-loading')).toBeHidden();
  const mainBefore = await page
    .locator('[data-testid="tier-item"]')
    .evaluateAll((els) => els.map((el) => el.getAttribute('data-node-id')));

  const writes: string[] = [];
  let armed = false;
  page.on('request', (req) => {
    if (!armed) return;
    const url = req.url();
    if (req.method() === 'POST' && (url.endsWith('/plan') || url.endsWith('/state'))) {
      writes.push(url);
    }
  });

  await page.locator('[data-testid="tier-tab"][data-tier="sprint"]').click();
  armed = true;
  await page
    .locator('[data-testid="tier-item"][data-node-id="n3"] [data-testid="include-item"]')
    .click();
  await expect(page.getByTestId('include-modal')).toBeVisible();
  await page.getByTestId('cancel-include').click();
  await expect(page.getByTestId('include-modal')).toBeHidden();
  armed = false;

  expect(writes).toEqual([]);
  expect(await getState(request)).toEqual(before);
  await expect(page.getByTestId('include-result')).toHaveCount(0);

  await page.locator('[data-testid="tier-tab"][data-tier="main"]').click();
  const mainAfter = await page
    .locator('[data-testid="tier-item"]')
    .evaluateAll((els) => els.map((el) => el.getAttribute('data-node-id')));
  expect(mainAfter).toEqual(mainBefore);
});

test('WEB-14 AC3：暂缓项都带三种原因之一，且展示依据/置信度/风险', async ({ page, request }) => {
  await seedState(request, {
    target: 80,
    dailyBudget: [{ date: '2026-12-21', minutes: 30 }],
  });
  await page.goto('/c/c_1/list');
  await expect(page.getByTestId('tier-loading')).toBeHidden();
  await page.locator('[data-testid="tier-tab"][data-tier="defer"]').click();

  const items = page.getByTestId('tier-item');
  const count = await items.count();
  expect(count).toBeGreaterThanOrEqual(2);
  const allowed = ['low_ratio', 'long_chain', 'low_signal'];
  const labels = ['提分性价比低', '先修链较长', '依据信号不足'];
  let missing = 0;
  for (let index = 0; index < count; index += 1) {
    const item = items.nth(index);
    const reason = await item.getAttribute('data-reason');
    const reasonText = (await item.getByTestId('tier-reason').innerText()).trim();
    if (
      reason === null ||
      !allowed.includes(reason) ||
      !labels.some((label) => reasonText.includes(label))
    ) {
      missing += 1;
    }
    const basis = (await item.getByTestId('tier-basis').innerText()).trim();
    const confidence = (await item.getByTestId('tier-confidence').innerText()).trim();
    const risk = (await item.getByTestId('tier-risk').innerText()).trim();
    if (basis === '' || confidence === '' || risk === '') missing += 1;
  }
  expect(missing).toBe(0);
});
