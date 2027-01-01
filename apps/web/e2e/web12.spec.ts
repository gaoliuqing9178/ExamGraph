import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.beforeEach(async ({ request }) => {
  await request.post('http://127.0.0.1:4274/__reset');
});

test('WEB-12 AC1/AC2/AC3：字幕对齐、5 句跳转误差 <200ms、暂停拖动同步、倍速零新请求', async ({
  page,
}) => {
  const networkAfterReady: string[] = [];
  let trackRequests = false;
  page.on('request', (req) => {
    if (trackRequests && req.url().includes('/audio/')) networkAfterReady.push(req.url());
  });

  await page.goto('/c/c_learn/learn/n_listen');
  await expect(page.getByTestId('listen-panel')).toHaveAttribute('data-audio-status', 'ready');
  await expect(page.getByTestId('listen-sync-lecture')).toContainText('CIDR');
  await expect(page.getByTestId('subtitle-line-0')).toHaveAttribute('data-active', 'true');

  // AC2：点 5 个不同句，校验 audio.currentTime 与 segments.startMs 误差 < 200ms
  const expectedStarts = [0, 6000, 12200, 18200, 24200];
  for (let i = 0; i < expectedStarts.length; i += 1) {
    await page.getByTestId(`subtitle-line-${i}`).click();
    await expect(page.getByTestId(`subtitle-line-${i}`)).toHaveAttribute('data-active', 'true');
    const actualMs = await page.locator('audio').evaluate((el) =>
      Math.round((el as HTMLAudioElement).currentTime * 1000),
    );
    expect(Math.abs(actualMs - expectedStarts[i]!)).toBeLessThan(200);
  }

  // 暂停状态下拖动进度条也立即更新高亮句
  await page.getByTestId('listen-play-toggle').click().catch(() => undefined);
  await page.locator('audio').evaluate((el) => (el as HTMLAudioElement).pause());
  await page.getByTestId('listen-seek-bar').fill('13000');
  await page.getByTestId('listen-seek-bar').dispatchEvent('input');
  await expect(page.getByTestId('subtitle-line-2')).toHaveAttribute('data-active', 'true');
  await expect(page.getByTestId('listen-aria-live')).toContainText('斜线二十六');

  // AC3：切换 1.5x 与 1.25x 倍速无任何新音频网络请求
  trackRequests = true;
  await page.getByTestId('rate-1.5').click();
  await expect(page.locator('audio')).toHaveJSProperty('playbackRate', 1.5);
  await page.getByTestId('rate-1.25').click();
  await expect(page.locator('audio')).toHaveJSProperty('playbackRate', 1.25);
  expect(networkAfterReady).toEqual([]);
});

test('WEB-12 AC4：axe WCAG 2.1 AA 无严重问题，键盘播放/跳句/变速与 aria-live 播报', async ({
  page,
}) => {
  await page.goto('/c/c_learn/learn/n_listen');
  await expect(page.getByTestId('listen-panel')).toHaveAttribute('data-audio-status', 'ready');

  const axe = await new AxeBuilder({ page })
    .include('[data-testid="listen-panel"]')
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  const severe = axe.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
  expect(severe).toEqual([]);

  // 键盘操作：聚焦面板 → 空格播放 → 右键跳句 → 3 切 1.5x → 空格暂停
  await page.getByTestId('listen-panel').focus();
  await page.keyboard.press(' ');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('3');
  await expect(page.getByTestId('listen-panel')).toHaveAttribute('data-playback-rate', '1.5');
  await expect(page.getByTestId('listen-aria-live')).not.toBeEmpty();
});

test('WEB-12 AC5：audio=none 显示配额字数并按需生成，配额耗尽显示恢复时间', async ({ page }) => {
  // 无音频 + 按需生成（经过 chunk 0 首段 → ready）
  await page.goto('/c/c_learn/learn/n_prac');
  await page.getByTestId('tab-listen').click();
  await expect(page.getByTestId('listen-placeholder')).toContainText('语音未生成');
  await expect(page.getByTestId('listen-placeholder')).toContainText('320 字配额');
  await page.getByTestId('listen-generate-btn').click();
  await expect(page.getByTestId('listen-panel')).toHaveAttribute('data-audio-status', 'ready');

  // 配额耗尽 422 TTS_BUDGET_EXCEEDED
  await page.goto('/c/c_learn/learn/n_read');
  await page.getByTestId('tab-listen').click();
  await page.getByTestId('listen-generate-btn').click();
  await expect(page.getByTestId('listen-generate-error')).toContainText('2027-01-01T00:00:00.000Z');
});
