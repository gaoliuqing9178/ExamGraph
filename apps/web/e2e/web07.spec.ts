import { expect, test } from '@playwright/test';

test.beforeEach(async ({ request }) => {
  await request.post('http://127.0.0.1:4274/__reset');
});

test('WEB-07 AC1：五个视图共享同一 nodeId，降级图表与未就绪音频展示占位且可继续学习', async ({ page }) => {
  await page.goto('/c/c_learn/learn/n_vis');
  await expect(page.getByTestId('learn-page')).toHaveAttribute('data-node-id', 'n_vis');
  await expect(page.getByTestId('tab-diagram')).toContainText('精简版');

  for (const tab of ['lecture', 'listen', 'diagram', 'source', 'practice'] as const) {
    await page.getByTestId(`tab-${tab}`).click();
    await expect(page.getByTestId('learn-content')).toHaveAttribute('data-active-view', tab);
    await expect(page.getByTestId('learn-content')).toHaveAttribute('data-node-id', 'n_vis');
  }
  await page.getByTestId('tab-listen').click();
  await expect(page.getByTestId('listen-placeholder')).toBeVisible();
});

test('WEB-07 AC2：无历史进度按 modes[0] 打开视图，关闭 AI 讲解后仅留原页与练习', async ({ page }) => {
  const cases: { nodeId: string; view: string }[] = [
    { nodeId: 'n_read', view: 'lecture' },
    { nodeId: 'n_listen', view: 'listen' },
    { nodeId: 'n_vis', view: 'diagram' },
    { nodeId: 'n_prac', view: 'practice' },
  ];
  for (const item of cases) {
    await page.goto(`/c/c_learn/learn/${item.nodeId}`);
    await expect(page.getByTestId('learn-content')).toHaveAttribute('data-active-view', item.view);
  }

  await page.goto('/c/c_learn/settings');
  await page.getByTestId('toggle-ai-explain').uncheck();
  await expect(page.getByTestId('settings-saved')).toContainText('已关闭');

  await page.goto('/c/c_learn/learn/n_vis');
  await expect(page.getByTestId('tab-lecture')).toHaveCount(0);
  await expect(page.getByTestId('tab-listen')).toHaveCount(0);
  await expect(page.getByTestId('tab-diagram')).toHaveCount(0);
  await expect(page.getByTestId('learn-content')).toHaveAttribute('data-active-view', 'source');

  await page.goto('/c/c_learn/learn/n_prac');
  await expect(page.getByTestId('learn-content')).toHaveAttribute('data-active-view', 'practice');
});

test('WEB-07 AC3：重入恢复讲义滚动位置、原页视图与听讲 audioMs', async ({ page }) => {
  // 1) 讲义滚动位置恢复
  await page.goto('/c/c_learn/learn/n_read');
  await expect(page.getByTestId('learn-content')).toHaveAttribute('data-active-view', 'lecture');
  const savedScroll = await page.getByTestId('learn-scroll-container').evaluate((el) => {
    el.scrollTop = 260;
    el.dispatchEvent(new Event('scroll'));
    return el.scrollTop;
  });
  expect(savedScroll).toBeGreaterThan(100);
  await page.waitForTimeout(450);

  await page.reload();
  await expect(page.getByTestId('learn-content')).toHaveAttribute('data-active-view', 'lecture');
  await page.waitForTimeout(150);
  const restoredScroll = await page
    .getByTestId('learn-scroll-container')
    .evaluate((el) => el.scrollTop);
  expect(Math.abs(restoredScroll - savedScroll)).toBeLessThan(50);

  // 2) 听讲 audioMs 恢复
  await page.getByTestId('tab-listen').click();
  await page.getByTestId('audio-position-ms').fill('15500');
  await page.getByTestId('audio-position-ms').dispatchEvent('change');
  await page.waitForTimeout(200);
  await page.reload();
  await expect(page.getByTestId('learn-content')).toHaveAttribute('data-active-view', 'listen');
  await expect(page.getByTestId('audio-position-ms')).toHaveValue('15500');

  // 3) 原页视图精确恢复（区分于 lecture）
  await page.getByTestId('tab-source').click();
  await page.waitForTimeout(200);
  await page.reload();
  await expect(page.getByTestId('learn-content')).toHaveAttribute('data-active-view', 'source');

  // 4) 回归：滚动后 250ms 内立即切到下一节点，不得串写 scrollY
  await page.getByTestId('tab-lecture').click();
  await page.getByTestId('learn-scroll-container').evaluate((el) => {
    el.scrollTop = 300;
    el.dispatchEvent(new Event('scroll'));
  });
  await page.getByTestId('nav-next').click();
  await expect(page.getByTestId('learn-page')).toHaveAttribute('data-node-id', 'n_listen');
  await page.waitForTimeout(400);
  const nextScroll = await page
    .getByTestId('learn-scroll-container')
    .evaluate((el) => el.scrollTop);
  expect(nextScroll).toBe(0);
});

test('WEB-07 AC4：会话内手动切换视图后返回再进入仍停留用户选择，且“我哪里没懂”触发反馈', async ({ page }) => {
  await page.goto('/c/c_learn/learn/n_vis');
  await expect(page.getByTestId('learn-content')).toHaveAttribute('data-active-view', 'diagram');
  await page.getByTestId('tab-practice').click();
  await expect(page.getByTestId('learn-content')).toHaveAttribute('data-active-view', 'practice');

  await page.getByRole('link', { name: '修改目标与预算' }).click();
  await expect(page.getByTestId('route-view')).toHaveAttribute('data-route', 'setup');
  await page.goBack();
  await expect(page.getByTestId('learn-content')).toHaveAttribute('data-active-view', 'practice');

  await page.getByTestId('misunderstood-tag-1').click();
  await page.getByTestId('misunderstood-submit').click();
  await expect(page.getByTestId('misunderstood-ok')).toContainText('+0.25');
});
