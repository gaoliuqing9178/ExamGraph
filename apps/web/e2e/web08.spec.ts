import { expect, test } from '@playwright/test';

test.beforeEach(async ({ request }) => {
  await request.post('http://127.0.0.1:4274/__reset');
});

test('WEB-08 AC1/AC2：滚动正文左栏大纲高亮跟随，KaTeX 公式与 speech 正常渲染且零控制台报错', async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto('/c/c_learn/learn/n_read');
  await expect(page.getByTestId('learn-content')).toHaveAttribute('data-active-view', 'lecture');
  await expect(page.getByTestId('lecture-source-meta')).toContainText('2026-12-22');
  await expect(page.locator('.katex')).toHaveCount(4);
  await expect(page.getByTestId('formula-speech')).toContainText('二的 32 减 p 次方减二');

  // AC1：手动滚动到 sec-s3 区域，验证左栏高亮跟随
  await page.getByTestId('learn-scroll-container').evaluate((el) => {
    const target = document.getElementById('sec-s3');
    if (target !== null) {
      el.scrollTop = Math.max(0, target.offsetTop - 16);
      el.dispatchEvent(new Event('scroll'));
    }
  });
  await expect(page.getByTestId('outline-sec-s3')).toHaveAttribute('data-active', 'true');

  // 术语表抽屉
  await page.getByTestId('glossary-toggle').click();
  await expect(page.getByTestId('glossary-drawer')).toContainText('CIDR');
  await page.getByTestId('glossary-close').click();
  await expect(page.getByTestId('glossary-drawer')).toHaveCount(0);

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('WEB-08 AC3/AC4：没懂反馈使下一次判定 penalty 从 0→0.25，degraded 讲义展示以原页为准', async ({
  page,
}) => {
  let latestPenalty: number | null = null;
  page.on('response', async (res) => {
    if (res.url().includes('/api/v1/courses/c_learn/plan') && res.request().method() === 'POST') {
      const json = (await res.json()) as {
        design: { judgments: { nodeId: string; factors: { penalty: number } }[] };
      };
      const found = json.design.judgments.find((j) => j.nodeId === 'n_vis');
      if (found !== undefined) latestPenalty = found.factors.penalty;
    }
  });

  await page.goto('/c/c_learn/learn/n_vis');
  await page.getByTestId('tab-lecture').click();
  await expect(page.getByTestId('lecture-degraded-banner')).toContainText('以原页为准');
  expect(latestPenalty).toBe(0);

  await page.getByTestId('misunderstood-tag-0').click();
  await page.getByTestId('misunderstood-submit').click();
  await expect(page.getByTestId('misunderstood-ok')).toContainText('+0.25');
  await expect.poll(() => latestPenalty).toBe(0.25);
});
