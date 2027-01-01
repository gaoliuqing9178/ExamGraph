/**
 * QA-02 浏览器兼容性自动化检查（Chromium / WebKit 双引擎，§1.3）。
 * 覆盖核心路由在两个自动化引擎上的加载、主视图可见、零 JS/Console 致命错误与零横向溢出。
 * 声明：WebKit 自动化引擎不等于 macOS Safari 实体机覆盖；无实体 Safari 环境仍按缺证单列。
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '../apps/web/node_modules/@playwright/test/index.mjs';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
const API_PORT = Number(process.env['QA01_API_PORT'] ?? 3299);
const API_URL = `http://127.0.0.1:${API_PORT}`;
const OUT_DIR = resolve(REPO_ROOT, '.tmp/workflow/qa02/compat');

const SOURCE_PPTX = resolve(
  REPO_ROOT,
  'data/presets/tcpip-routing-2026/source/TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx',
);

test('QA-02 核心页面双引擎兼容检查（无 pageerror/console error 且无横向溢出）', async ({
  page,
  request,
  browserName,
  browser,
}) => {
  mkdirSync(OUT_DIR, { recursive: true });
  const userId = `u_qa02_compat_${browserName}_${Date.now()}`;
  await request.post(`${API_URL}/__qa01/ensure-user`, { data: { userId } });

  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      if (!/favicon\.ico/u.test(txt)) consoleErrors.push(txt);
    }
  });

  try {
    await page.addInitScript((uid) => {
      window.localStorage.setItem('examgraph.subject', uid);
      window.localStorage.setItem(
        'examgraph.settings.v1',
        JSON.stringify({ subject: uid, aiExplainEnabled: true, privacyAck: true }),
      );
    }, userId);

    // 经真实 UI 上传预置 PPTX 夹具建立课程
    await page.goto('/new');
    await page.getByTestId('course-name').waitFor({ state: 'visible' });
    await page.setInputFiles('[data-testid="upload-input"]', SOURCE_PPTX);
    await page.getByTestId('course-name').fill(`QA-02 Compat (${browserName})`);
    await page.getByTestId('exams-text').fill('1. IPv4 subnet routing');
    await page.getByTestId('license-ack').check();
    await page.getByTestId('submit-upload').click();
    const privacyCb = page.getByTestId('privacy-ack-checkbox');
    if (await privacyCb.isVisible({ timeout: 3000 }).catch(() => false)) {
      await privacyCb.check();
      await page.getByTestId('privacy-confirm').click();
    }
    await page.waitForURL(/\/c\/[^/]+\/import\/[^/]+$/u, { timeout: 60_000 });
    const match = /\/c\/([^/]+)\/import\/[^/]+$/u.exec(page.url());
    expect(match).not.toBeNull();
    const courseId = match![1]!;
    await page.getByTestId('sse-status').filter({ hasText: '已完成' }).waitFor({ timeout: 120_000 });

    const graphRes = await request.get(`${API_URL}/api/v1/courses/${courseId}/graph`, {
      headers: { authorization: `Bearer ${userId}` },
    });
    expect(graphRes.ok()).toBe(true);
    const graph = (await graphRes.json()) as { nodes: Array<{ id: string }> };
    const nodeId = graph.nodes[0]!.id;

    const routes = [
      { name: 'home', path: '/' },
      { name: 'new-course', path: '/new' },
      { name: 'setup', path: `/c/${courseId}/setup` },
      { name: 'plan', path: `/c/${courseId}/plan` },
      { name: 'learn', path: `/c/${courseId}/learn/${nodeId}` },
      { name: 'graph', path: `/c/${courseId}/graph` },
      { name: 'settings', path: `/c/${courseId}/settings` },
    ];

    const routeResults: Array<{
      name: string;
      path: string;
      scrollWidth: number;
      clientWidth: number;
      overflow: boolean;
    }> = [];

    for (const route of routes) {
      await page.goto(route.path, { waitUntil: 'networkidle' });
      await expect(page.locator('[data-testid="route-view"]').first()).toBeVisible();
      const dims = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      const overflow = dims.scrollWidth > dims.clientWidth + 2;
      routeResults.push({
        name: route.name,
        path: route.path,
        ...dims,
        overflow,
      });
      expect(overflow, `${browserName} ${route.name} 横向溢出`).toBe(false);
    }

    expect(pageErrors, `${browserName} pageErrors`).toEqual([]);
    expect(consoleErrors, `${browserName} consoleErrors`).toEqual([]);

    writeFileSync(
      join(OUT_DIR, `compat-${browserName}.json`),
      `${JSON.stringify(
        {
          browserName,
          engineVersion: browser.version(),
          checkedAt: new Date().toISOString(),
          routes: routeResults,
          pageErrors,
          consoleErrors,
          manualGapNote:
            'Desktop Edge & macOS Safari real-device checks were NOT executed in this Win11 automated environment.',
        },
        null,
        2,
      )}\n`,
      'utf8',
    );
  } finally {
    await request.post(`${API_URL}/__qa01/cleanup`, { data: { userId } }).catch(() => undefined);
  }
});
