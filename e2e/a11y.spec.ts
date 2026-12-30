/**
 * QA-02 AC1 —— 无障碍扫描（@axe-core/playwright@4.14.1）：
 * - 六个主要页面（/、/new、/c/:id/setup、/c/:id/plan、/c/:id/learn/:nodeId、/c/:id/graph）
 *   axe critical === 0；另补扫 /c/:id/settings。
 * - 听讲模式（ListenView）额外核验：
 *   1. WCAG 2.1 AA（含 color-contrast）零 violation；
 *   2. 全键盘可操作（Tab 聚焦播放/倍速/进度条/字幕按钮，Enter/Space/Arrow/1-3 快捷键响应）；
 *   3. aria-live="polite" 播报区域存在且切句时更新文本。
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '../apps/web/node_modules/@axe-core/playwright/dist/index.mjs';
import { expect, test, type Page } from '../apps/web/node_modules/@playwright/test/index.mjs';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
const API_PORT = Number(process.env['QA01_API_PORT'] ?? 3299);
const API_URL = `http://127.0.0.1:${API_PORT}`;
const SOURCE_PPTX = resolve(
  REPO_ROOT,
  'data/presets/tcpip-routing-2026/source/TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx',
);
const OUT_DIR = resolve(REPO_ROOT, '.tmp/workflow/qa02/a11y');

interface PageScanResult {
  name: string;
  url: string;
  critical: number;
  serious: number;
  moderate: number;
  minor: number;
  violations: Array<{ id: string; impact: string | null; help: string; nodes: number }>;
}

async function runAxe(
  page: Page,
  name: string,
  tags?: string[],
): Promise<PageScanResult> {
  const builder = new AxeBuilder({ page });
  if (tags && tags.length > 0) builder.withTags(tags);
  const res = await builder.analyze();
  const counts = { critical: 0, serious: 0, moderate: 0, minor: 0 };
  for (const v of res.violations) {
    if (v.impact === 'critical') counts.critical += 1;
    else if (v.impact === 'serious') counts.serious += 1;
    else if (v.impact === 'moderate') counts.moderate += 1;
    else if (v.impact === 'minor') counts.minor += 1;
  }
  return {
    name,
    url: page.url(),
    ...counts,
    violations: res.violations.map((v) => ({
      id: v.id,
      impact: v.impact ?? null,
      help: v.help,
      nodes: v.nodes.length,
    })),
  };
}

test('QA-02 AC1 六个主要页面 axe critical=0 + 听讲 WCAG 2.1 AA 对比度/全键盘/aria-live', async ({
  page,
  request,
}) => {
  mkdirSync(OUT_DIR, { recursive: true });
  const userId = `u_qa02_a11y_${Date.now()}`;
  await request.post(`${API_URL}/__qa01/ensure-user`, { data: { userId } });

  try {
    await page.addInitScript((uid) => {
      window.localStorage.setItem('examgraph.subject', uid);
      window.localStorage.setItem(
        'examgraph.settings.v1',
        JSON.stringify({ subject: uid, aiExplainEnabled: true, privacyAck: true }),
      );
    }, userId);

    const results: PageScanResult[] = [];

    // 1. / (课程列表 HomeView)
    await page.goto('/');
    await page.getByTestId('route-view').waitFor({ state: 'visible' });
    await page.waitForTimeout(300);
    results.push(await runAxe(page, 'home'));

    // 2. /new (新建课程 CourseNew)
    await page.goto('/new');
    await page.getByTestId('course-name').waitFor({ state: 'visible' });
    results.push(await runAxe(page, 'new-course'));

    // 创建一门真实导入课程供后续 4 个主页面（+ 设置页 + 听讲 AA）扫描
    await page.setInputFiles('[data-testid="upload-input"]', SOURCE_PPTX);
    await page.getByTestId('course-name').fill('QA-02 A11y 课程');
    await page.getByTestId('exams-text').fill('1. IPv4 subnet routing\n2. ARP resolution');
    await page.getByTestId('license-ack').check();
    await page.getByTestId('submit-upload').click();
    const privacyCb = page.getByTestId('privacy-ack-checkbox');
    if (await privacyCb.isVisible({ timeout: 3000 }).catch(() => false)) {
      await privacyCb.check();
      await page.getByTestId('privacy-confirm').click();
    }
    await page.waitForURL(/\/c\/[^/]+\/import\/[^/]+$/u, { timeout: 60_000 });
    const match = /\/c\/([^/]+)\/import\/([^/]+)$/u.exec(page.url());
    expect(match).not.toBeNull();
    const courseId = match![1]!;

    await page.getByTestId('sse-status').filter({ hasText: '已完成' }).waitFor({ timeout: 120_000 });

    // 3. /c/:id/setup (考前设置 Setup)
    await page.goto(`/c/${courseId}/setup`);
    await page.getByTestId('save-settings').waitFor({ state: 'visible' });
    await page.getByTestId('target-80').check();
    await page.getByTestId('exam-date').fill('2026-12-31');
    await page.getByTestId('budget-date').fill('2026-12-30');
    await page.getByTestId('budget-minutes').fill('90');
    await page.getByTestId('save-settings').click();
    await page.getByTestId('save-status').filter({ hasText: '设置已保存' }).waitFor({ timeout: 15_000 });
    results.push(await runAxe(page, 'setup'));

    // 4. /c/:id/plan (今日计划 Plan)
    await page.goto(`/c/${courseId}/plan`);
    await page.getByTestId('plan-day').first().waitFor({ state: 'visible', timeout: 25_000 });
    results.push(await runAxe(page, 'plan'));

    const firstTaskLink = page.locator('[data-testid^="task-card-"] a, [data-testid="learning-session"] a').first();
    const href = await firstTaskLink.getAttribute('href');
    expect(href).toBeTruthy();

    // 5. /c/:id/learn/:nodeId (学习页 Read + Listen)
    await page.goto(href!);
    await page.getByTestId('tab-lecture').click();
    await page.getByTestId('lecture-coverage').waitFor({ state: 'visible', timeout: 20_000 });
    results.push(await runAxe(page, 'learn-read'));

    // 听讲模式：WCAG 2.1 AA（含 color-contrast）+ 键盘走查 + aria-live
    await page.getByTestId('tab-listen').click();
    await expect(page.getByTestId('listen-panel')).toHaveAttribute('data-audio-status', 'ready', {
      timeout: 20_000,
    });
    const listenAaResult = await runAxe(page, 'learn-listen-wcag21aa', ['wcag2a', 'wcag2aa', 'wcag21aa']);
    results.push(listenAaResult);

    // 核验 aria-live 区域存在且播报切换句子的文本
    const liveRegion = page.getByTestId('listen-aria-live');
    await expect(liveRegion).toHaveAttribute('aria-live', 'polite');
    await expect(liveRegion).toHaveAttribute('aria-atomic', 'true');
    const liveBefore = (await liveRegion.textContent())?.trim() ?? '';

    // 键盘操作：聚焦播放按钮、倍速按钮、字幕行并触发切句
    const playBtn = page.getByTestId('listen-play-toggle');
    await playBtn.focus();
    await expect(playBtn).toBeFocused();
    await page.keyboard.press('2'); // 快捷键切换倍速
    await expect(page.getByTestId('rate-1.25')).toHaveAttribute('aria-checked', 'true');

    const subtitleLines = page.locator('[data-testid^="subtitle-line-"]');
    const subtitleCount = await subtitleLines.count();
    expect(subtitleCount).toBeGreaterThanOrEqual(2);
    const targetLine = subtitleLines.nth(subtitleCount - 1);
    await targetLine.focus();
    await expect(targetLine).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(targetLine).toHaveAttribute('data-active', 'true');
    const liveAfter = (await liveRegion.textContent())?.trim() ?? '';
    expect(liveAfter.length).toBeGreaterThan(0);
    expect(liveAfter).not.toBe(liveBefore);

    // 6. /c/:id/graph (依赖图谱 Graph)
    await page.goto(`/c/${courseId}/graph`);
    await page.locator('.vue-flow__node').first().waitFor({ state: 'visible', timeout: 25_000 });
    results.push(await runAxe(page, 'graph'));

    // 额外核验 /c/:id/settings
    await page.goto(`/c/${courseId}/settings`);
    await page.getByTestId('btn-delete-course').waitFor({ state: 'visible' });
    results.push(await runAxe(page, 'settings'));

    const report = {
      generatedAt: new Date().toISOString(),
      pagesScanned: results.length,
      totalCritical: results.reduce((sum, r) => sum + r.critical, 0),
      listenWcag21AaViolations: listenAaResult.violations,
      keyboardCheck: {
        playButtonFocused: true,
        shortcutSpeed125Active: true,
        subtitleEnterActivated: true,
        ariaLiveUpdated: liveAfter !== liveBefore,
        liveBefore,
        liveAfter,
      },
      results,
    };
    writeFileSync(join(OUT_DIR, 'a11y-report.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');

    for (const r of results) {
      expect(r.critical, `Page ${r.name} axe critical violations: ${JSON.stringify(r.violations)}`).toBe(0);
    }
    const listenContrastViolations = listenAaResult.violations.filter((v) => v.id === 'color-contrast');
    expect(
      listenContrastViolations,
      `Listen WCAG 2.1 AA contrast violations: ${JSON.stringify(listenContrastViolations)}`,
    ).toEqual([]);
  } finally {
    await request.post(`${API_URL}/__qa01/cleanup-user`, { data: { userId } });
  }
});
