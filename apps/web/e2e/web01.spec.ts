import { expect, test } from '@playwright/test';

interface RouteExpectation {
  path: string;
  name: string;
  params?: Record<string, string>;
}

const routeExpectations: RouteExpectation[] = [
  { path: '/', name: 'home' },
  { path: '/new', name: 'new-course' },
  { path: '/c/c_1/import/job_1', name: 'import', params: { id: 'c_1', jobId: 'job_1' } },
  { path: '/c/c_1/setup', name: 'setup', params: { id: 'c_1' } },
  { path: '/c/c_1/quiz', name: 'quiz', params: { id: 'c_1' } },
  { path: '/c/c_1/plan', name: 'plan', params: { id: 'c_1' } },
  { path: '/c/c_1/learn/n_1', name: 'learn', params: { id: 'c_1', nodeId: 'n_1' } },
  { path: '/c/c_1/graph', name: 'graph', params: { id: 'c_1' } },
  { path: '/c/c_1/list', name: 'list', params: { id: 'c_1' } },
  { path: '/c/c_1/settings', name: 'settings', params: { id: 'c_1' } },
  { path: '/eval', name: 'eval' },
];

test('AC1：11 条路由均可达，参数化路由定位到指定资源', async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => consoleErrors.push(error.message));

  for (const item of routeExpectations) {
    await page.goto(item.path);
    await expect(page.getByTestId('route-view')).toHaveAttribute('data-route', item.name);

    if (item.params !== undefined) {
      const raw = await page.getByTestId('route-params').textContent();
      const params = JSON.parse(raw ?? '{}') as Record<string, string | null>;
      for (const [key, value] of Object.entries(item.params)) {
        expect(params[key], `${item.path} 的 ${key}`).toBe(value);
      }
    }
  }

  expect(consoleErrors).toEqual([]);
});

test('AC2：断网 5 秒恢复后 SSE 自动重连并补发事件', async ({ page, context }) => {
  await page.goto('/c/c_1/import/job_1');
  await expect(page.getByTestId('sse-log')).toContainText('事件 stage #1');

  await context.setOffline(true);
  await page.waitForTimeout(5000);
  await context.setOffline(false);

  await expect(page.getByTestId('sse-log')).toContainText('已重连', { timeout: 30_000 });
  await expect(page.getByTestId('sse-log')).toContainText('Last-Event-ID=1', {
    timeout: 30_000,
  });
  await expect(page.getByTestId('sse-log')).toContainText('事件 stage #2', { timeout: 30_000 });
});

test('AC3：接口 500 统一 toast，无未捕获异常', async ({ page }) => {
  await page.route('**/health', (route) =>
    route.fulfill({ status: 500, contentType: 'text/plain', body: 'boom' }),
  );

  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const text = message.text();
    // mock 500 时浏览器自带资源加载错误，不是应用未捕获异常；只拦截应用侧 console error
    if (text.startsWith('Failed to load resource: the server responded with a status of 500')) {
      return;
    }
    errors.push(text);
  });

  await page.goto('/');
  await expect(page.getByText(/请求失败（500）/u).first()).toBeVisible();
  expect(errors).toEqual([]);
});
