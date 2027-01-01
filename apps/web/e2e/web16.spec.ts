import { expect, test } from '@playwright/test';

test.beforeEach(async ({ request }) => {
  await request.post('http://127.0.0.1:4274/__reset');
});

test('WEB-16 AC1/AC2：关闭 AI 讲解隐藏三视图、音色与隐私清单、导出、二次确认删除回列表并验证删除', async ({
  page,
}) => {
  await page.goto('/c/c_learn/settings');

  // 音色展示与诚实试听
  await expect(page.getByTestId('voice-current')).toContainText('女声·温和');
  await expect(page.getByTestId('voice-catalog')).toContainText('Azure');
  await page.getByTestId('voice-preview-btn').click();
  await expect(page.getByTestId('voice-preview-status')).toContainText('正在试听');

  // 隐私说明与第三方供应商面板
  await page.getByTestId('open-privacy-panel').click();
  await expect(page.getByTestId('privacy-panel')).toContainText('DashScope');
  await expect(page.getByTestId('privacy-panel')).toContainText('火山方舟');
  await expect(page.getByTestId('privacy-panel')).toContainText('docs/privacy.md');

  // 导出触发下载
  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('btn-export').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toContain('examgraph-export-');

  // AC1：关闭 AI 讲解后学习页隐藏讲义/听讲/图表三个视图
  await page.getByTestId('toggle-ai-explain').uncheck();
  await expect(page.getByTestId('settings-saved')).toContainText('已关闭');
  await page.goto('/c/c_learn/learn/n_read');
  await expect(page.getByTestId('tab-lecture')).toHaveCount(0);
  await expect(page.getByTestId('tab-listen')).toHaveCount(0);
  await expect(page.getByTestId('tab-diagram')).toHaveCount(0);
  await expect(page.getByTestId('tab-source')).toBeVisible();
  await expect(page.getByTestId('tab-practice')).toBeVisible();

  // AC2：回到设置页执行删除二次确认 → 取消不跳转 → 确认跳回 / → 首页验证删除 allClear
  await page.goto('/c/c_learn/settings');
  await page.getByTestId('btn-delete-course').click();
  await expect(page.getByTestId('delete-confirm-dialog')).toBeVisible();
  await page.getByTestId('btn-delete-cancel').click();
  await expect(page.getByTestId('delete-confirm-dialog')).toHaveCount(0);
  expect(page.url()).toContain('/settings');

  await page.getByTestId('btn-delete-course').click();
  await page.getByTestId('btn-delete-confirm').click();
  await expect(page).toHaveURL(/\/$/u);
  await expect(page.getByTestId('deleted-course-banner')).toBeVisible();
  await page.getByTestId('home-verify-deletion').click();
  await expect(page.getByTestId('home-verify-result')).toContainText('全部清除');
});
