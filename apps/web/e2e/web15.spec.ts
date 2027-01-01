import { expect, test } from '@playwright/test';

test.beforeEach(async ({ request }) => {
  await request.post('http://127.0.0.1:4274/__reset');
});

test('WEB-15 AC1/AC2：PDF.js 渲染与透明 SVG bbox 叠加在 1440→900 缩放与旋转后精确对齐，备注不画框', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/c/c_web15/learn/n_bbox');
  await page.getByTestId('open-evidence-drawer').click();
  await expect(page.getByTestId('evidence-drawer')).toBeVisible();
  await expect(page.getByTestId('evidence-mode')).toHaveAttribute('data-mode', 'bbox');

  const rects = page.getByTestId('evidence-bbox');
  await expect(rects).toHaveCount(2);
  await expect(page.getByTestId('evidence-notes')).toContainText('演讲者备注');

  const measure = async () => {
    return page.evaluate(() => {
      const box = document.querySelector('[data-testid="evidence-viewport-box"]');
      const overlay = document.querySelector('[data-testid="evidence-overlay"]');
      const r1 = document.querySelector('[data-testid="evidence-bbox"][data-block-id="b1"]');
      const r3 = document.querySelector('[data-testid="evidence-bbox"][data-block-id="b3"]');
      if (!box || !overlay || !r1 || !r3) return null;
      const bb = box.getBoundingClientRect();
      const b1 = r1.getBoundingClientRect();
      const b3 = r3.getBoundingClientRect();
      return {
        cssW: bb.width,
        cssH: bb.height,
        r1Ratio: {
          x0: (b1.left - bb.left) / bb.width,
          y0: (b1.top - bb.top) / bb.height,
          x1: (b1.right - bb.left) / bb.width,
          y1: (b1.bottom - bb.top) / bb.height,
        },
        r3Ratio: {
          x0: (b3.left - bb.left) / bb.width,
          y0: (b3.top - bb.top) / bb.height,
        },
      };
    });
  };

  await expect.poll(async () => (await measure())?.cssW ?? 0).toBeGreaterThan(200);
  const wide = await measure();
  expect(wide).not.toBeNull();
  expect(Math.abs(wide!.r1Ratio.x0 - 0.1)).toBeLessThan(0.02);
  expect(Math.abs(wide!.r1Ratio.y0 - 0.1)).toBeLessThan(0.02);
  expect(Math.abs(wide!.r1Ratio.x1 - 0.9)).toBeLessThan(0.02);
  expect(Math.abs(wide!.r1Ratio.y1 - 0.25)).toBeLessThan(0.02);
  expect(Math.abs(wide!.r3Ratio.y0 - 0.5)).toBeLessThan(0.02);

  // AC2：从 1440 缩到 900 宽后高亮比例保持不变（不偏移）
  await page.setViewportSize({ width: 900, height: 720 });
  await page.waitForTimeout(250);
  const narrow = await measure();
  expect(narrow).not.toBeNull();
  expect(Math.abs(narrow!.r1Ratio.x0 - 0.1)).toBeLessThan(0.02);
  expect(Math.abs(narrow!.r1Ratio.y0 - 0.1)).toBeLessThan(0.02);
  expect(Math.abs(narrow!.r1Ratio.x1 - 0.9)).toBeLessThan(0.02);
  expect(Math.abs(narrow!.r1Ratio.y1 - 0.25)).toBeLessThan(0.02);

  // 旋转 90° 后 SVG 与 viewport 同步变换
  await page.getByTestId('evidence-rotate').click();
  await expect(page.getByTestId('evidence-viewport-box')).toHaveAttribute('data-rotation', '90');
  await expect.poll(async () => (await measure())?.r1Ratio.x0 ?? 0).toBeGreaterThan(0.7);
});

test('WEB-15 AC3/AC4：失配/扫描/无渲染件三种降级各显可用证据，调参 1 秒内刷新计划', async ({
  page,
}) => {
  await page.goto('/c/c_web15/learn/n_mismatch');
  await page.getByTestId('open-evidence-drawer').click();
  await expect(page.getByTestId('evidence-mode')).toHaveAttribute('data-mode', 'ratio_mismatch');
  await expect(page.getByTestId('evidence-bbox')).toHaveCount(0);
  await page.locator('[data-testid="evidence-blocks"] [data-block-id="b1"]').click();
  await expect(page.locator('[data-testid="evidence-blocks"] [data-block-id="b1"]')).toHaveAttribute(
    'data-flashing',
    'true',
  );

  await page.goto('/c/c_web15/learn/n_scanned');
  await page.getByTestId('open-evidence-drawer').click();
  await expect(page.getByTestId('evidence-mode')).toHaveAttribute('data-mode', 'scanned');
  await expect(page.getByTestId('evidence-notice-scanned')).toContainText('该页无文本层，已为你定位到整页');
  await expect(page.getByTestId('evidence-bbox')).toHaveCount(0);

  await page.goto('/c/c_web15/learn/n_nopdf');
  await page.getByTestId('open-evidence-drawer').click();
  await expect(page.getByTestId('evidence-mode')).toHaveAttribute('data-mode', 'no_pdf');
  await expect(page.getByTestId('evidence-blocks')).toContainText('CIDR 使用前缀长度');
  await expect(page.getByTestId('evidence-bbox')).toHaveCount(0);

  await page.getByTestId('evidence-tab-explain').click();
  await page.getByTestId('evidence-tune-minutes').fill('35');
  await page.getByTestId('evidence-tune-apply').click();
  const badge = page.getByTestId('evidence-replan-ms');
  await expect(badge).toBeVisible();
  const ms = Number(await badge.getAttribute('data-replan-ms'));
  expect(ms).toBeLessThan(1000);
});
