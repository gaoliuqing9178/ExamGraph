import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '../apps/web/node_modules/@playwright/test/index.mjs';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
const API_PORT = Number(process.env['QA01_API_PORT'] ?? 3299);
const API_URL = `http://127.0.0.1:${API_PORT}`;
const SOURCE_PPTX = resolve(
  REPO_ROOT,
  'data/presets/tcpip-routing-2026/source/TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx',
);
const GOLD_PATH = resolve(REPO_ROOT, 'data/presets/tcpip-routing-2026/graph.json');
const OUT_DIR = resolve(REPO_ROOT, 'test-results/qa01');

function sha256File(p: string): string {
  return createHash('sha256').update(readFileSync(p)).digest('hex');
}

function loadAuthorizedExamText(): string {
  const gold = JSON.parse(readFileSync(GOLD_PATH, 'utf8')) as {
    exams?: Array<{ questionNo?: string; stem?: string; text?: string }>;
  };
  return (gold.exams ?? [])
    .slice(0, 5)
    .map((e, idx) => `${idx + 1}. ${(e.stem ?? e.text ?? 'IPv4 subnet routing question').trim()}`)
    .join('\n');
}

test('QA-01 §1.4 完整学习链路（上传 ≥60 页真实 PPTX + 真题 → 计划 → 讲义/听讲/图表/3题练习 → 完成与重排 → 刷新与第二设备恢复）', async ({
  browser,
  request,
}, testInfo) => {
  mkdirSync(OUT_DIR, { recursive: true });
  const browserName = testInfo.project.name;
  const userId = `u_qa01_${browserName}_${Date.now()}`;
  const examText = loadAuthorizedExamText();
  const pptxSha256 = sha256File(SOURCE_PPTX);

  await request.post(`${API_URL}/__qa01/ensure-user`, { data: { userId } });

  const ctx1 = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  let ctx2: Awaited<ReturnType<typeof browser.newContext>> | undefined;
  let ctx3: Awaited<ReturnType<typeof browser.newContext>> | undefined;

  try {
    await ctx1.addInitScript((uid) => {
      window.localStorage.setItem('examgraph.subject', uid);
      window.localStorage.setItem(
        'examgraph.settings.v1',
        JSON.stringify({ subject: uid, aiExplainEnabled: true }),
      );
    }, userId);
    const page = await ctx1.newPage();

    // 1. 新设备上传 178 页真实 PPTX + 授权真题
    await page.goto('/new');
    await page.setInputFiles('[data-testid="upload-input"]', SOURCE_PPTX);
    await page.getByTestId('course-name').fill(`QA-01 全链路 (${browserName})`);
    await page.getByTestId('exams-text').fill(examText);
    await page.getByTestId('license-ack').check();
    await page.getByTestId('submit-upload').click();
    await page.getByTestId('privacy-ack-checkbox').check();
    const t0 = Date.now();
    await page.getByTestId('privacy-confirm').click();

    await page.waitForURL(/\/c\/[^/]+\/import\/[^/]+$/u, { timeout: 60_000 });
    const uploadAcceptedMs = Date.now() - t0;
    const match = /\/c\/([^/]+)\/import\/([^/]+)$/u.exec(page.url());
    expect(match).not.toBeNull();
    const [, courseId, jobId] = match!;

    // 2. 订阅真实 SSE 流，以同一时钟精确捕捉 S7 checkpoint 图谱就绪、首篇讲义 asset_ready 与 S12 完成时间
    let sseGraphReadyMs: number | null = null;
    let firstLectureReadyMs: number | null = null;
    let s7EventOrder: number | null = null;
    let doneEventOrder: number | null = null;
    let doneEventCount = 0;
    let eventOrder = 0;
    const sseLines: string[] = [];
    const sseAbort = new AbortController();
    const sseTask = (async () => {
      try {
        const res = await fetch(`${API_URL}/api/v1/jobs/${jobId}/events`, {
          headers: { authorization: `Bearer ${userId}` },
          signal: sseAbort.signal,
        });
        const reader = res.body?.getReader();
        if (!reader) return;
        const decoder = new TextDecoder();
        let buffer = '';
        let currentEvent = '';
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let idx;
          while ((idx = buffer.indexOf('\n')) >= 0) {
            const line = buffer.slice(0, idx).replace(/\r$/, '');
            buffer = buffer.slice(idx + 1);
            const elapsed = Date.now() - t0;
            sseLines.push(`[+${elapsed}ms] ${line}`);
            if (line.startsWith('event:')) {
              currentEvent = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              eventOrder += 1;
              try {
                const payload = JSON.parse(line.slice(5).trim()) as {
                  kind?: string;
                  stepKey?: string;
                  stage?: string;
                };
                if (
                  currentEvent === 'checkpoint' &&
                  (payload.stepKey === 'S7' || payload.stage === 'S7') &&
                  sseGraphReadyMs === null
                ) {
                  sseGraphReadyMs = elapsed;
                  s7EventOrder = eventOrder;
                }
                if (
                  currentEvent === 'asset_ready' &&
                  payload.kind === 'lecture' &&
                  firstLectureReadyMs === null
                ) {
                  firstLectureReadyMs = elapsed;
                }
                if (currentEvent === 'done') {
                  doneEventCount += 1;
                  if (doneEventOrder === null) doneEventOrder = eventOrder;
                }
              } catch {
                // 忽略非 JSON 行
              }
            }
          }
        }
      } catch {
        // 完成后主动 abort
      }
    })();

    let totalDoneMs = 0;
    let bannerVisibleMs = 0;
    try {
      await page.getByTestId('graph-ready-banner').waitFor({ state: 'visible', timeout: 120_000 });
      bannerVisibleMs = Date.now() - t0;

      await page.getByTestId('sse-status').filter({ hasText: '已完成' }).waitFor({ timeout: 120_000 });
      totalDoneMs = Date.now() - t0;
      // 稍等让 SSE 流收尾落盘
      await page.waitForTimeout(300);
    } finally {
      sseAbort.abort();
      await sseTask;
      writeFileSync(join(OUT_DIR, `sse-${browserName}.log`), `${sseLines.join('\n')}\n`, 'utf8');
    }
    expect(sseGraphReadyMs).not.toBeNull();
    expect(firstLectureReadyMs).not.toBeNull();
    expect(doneEventCount).toBe(1);
    expect(s7EventOrder!).toBeLessThan(doneEventOrder!);
    const graphReadyMs = sseGraphReadyMs!;
    expect(firstLectureReadyMs!).toBeGreaterThanOrEqual(graphReadyMs);
    expect(firstLectureReadyMs!).toBeLessThanOrEqual(12 * 60 * 1000);
    expect(bannerVisibleMs).toBeGreaterThan(0);

    // 3. 保存考前设置
    await page.goto(`/c/${courseId}/setup`);
    await page.getByTestId('target-80').check();
    await page.getByTestId('exam-date').fill('2026-12-28');
    await page.getByTestId('scope-text').fill('重点掌握子网掩码与核心机制');
    await page.getByTestId('budget-date').fill('2026-12-26');
    await page.getByTestId('budget-minutes').fill('90');
    await page.getByTestId('save-settings').click();
    await page.getByTestId('save-status').filter({ hasText: '设置已保存' }).waitFor({ timeout: 15_000 });

    // 4. 诊断微测（3 章 × 3 = 9 道客观题）
    await page.goto(`/c/${courseId}/quiz`);
    await page.getByTestId('chapter-screen').waitFor({ state: 'visible', timeout: 30_000 });
    const chapterCount = await page.getByTestId('chapter-group').count();
    expect(chapterCount).toBe(3);
    for (let chIdx = 0; chIdx < chapterCount; chIdx += 1) {
      const cards = await page.getByTestId('quiz-question').all();
      for (const card of cards) {
        const qid = await card.getAttribute('data-question-id');
        // 刻意答错以形成「红（低掌握度）」，后续做 3 道随堂练习观察变黄/绿
        await page.getByTestId(`option-${qid}-B`).check();
      }
      await page.getByTestId('submit-chapter').click();
      await page.getByTestId('grade-result').first().waitFor({ state: 'visible', timeout: 15_000 });
      if (chIdx < chapterCount - 1) await page.getByTestId('next-chapter').click();
    }
    await page.getByTestId('finish-quiz').click();
    await page.getByTestId('quiz-complete').waitFor({ state: 'visible', timeout: 15_000 });

    // 5. 进入今日计划并打开第一个主线知识点
    await page.goto(`/c/${courseId}/plan`);
    await page.getByTestId('plan-day').first().waitFor({ state: 'visible', timeout: 25_000 });
    const firstTaskLink = page.locator('[data-testid^="task-card-"] a, [data-testid="learning-session"] a').first();
    await firstTaskLink.click();
    await page.waitForURL(/\/c\/[^/]+\/learn\/[^/]+$/u, { timeout: 25_000 });
    const learnMatch = /\/c\/[^/]+\/learn\/([^/?#]+)/u.exec(page.url());
    expect(learnMatch).not.toBeNull();
    const firstNodeId = learnMatch![1]!;

    // AC3 故意破坏一步以证明失败时产出 trace 与截图
    if (process.env['QA01_INJECT_FAIL'] === '1') {
      await expect(page.getByTestId('qa01-deliberate-missing-element')).toBeVisible({ timeout: 3000 });
    }

    // 6a. 读讲义（确认非降级或有覆盖度）
    await page.getByTestId('tab-lecture').click();
    await expect(page.getByTestId('lecture-coverage')).toBeVisible();

    // 6b. 听音频（确认音频就绪、无错误且可播放）
    await page.getByTestId('tab-listen').click();
    await expect(page.getByTestId('listen-panel')).toHaveAttribute('data-audio-status', 'ready');
    const audioErr = await page.locator('audio').evaluate((el) => (el as HTMLAudioElement).error?.message ?? null);
    expect(audioErr).toBeNull();
    await page.getByTestId('listen-play-toggle').click();
    await expect(page.getByTestId('listen-media-error')).toHaveCount(0);

    // 6c. 查看流程图（确认图表与 AI 归因/查看依据）
    await page.getByTestId('tab-diagram').click();
    await expect(page.getByTestId('diagram-panel')).toBeVisible();
    await expect(page.getByTestId('diagram-attribution')).toContainText('本图由 AI 基于课件');
    await expect(page.getByTestId('diagram-view-evidence')).toBeVisible();

    // 6d. 完成 3 道随堂练习（走真实 POST /grade，观察掌握度提升）
    await page.getByTestId('tab-practice').click();
    const inlineSection = page.getByTestId('inline-practice-section');
    await expect(inlineSection).toBeVisible();
    const practiceCards = await inlineSection.locator('[data-testid^="practice-card-"]').all();
    expect(practiceCards.length).toBeGreaterThanOrEqual(3);

    const beforeStateRes = await request.get(`${API_URL}/api/v1/courses/${courseId}/state`, {
      headers: { authorization: `Bearer ${userId}` },
    });
    const beforeState = (await beforeStateRes.json()) as {
      nodeStates: Record<string, { p: number; done?: boolean }>;
    };
    const pBefore = beforeState.nodeStates[firstNodeId]?.p ?? 0.2;

    for (let i = 0; i < 3; i += 1) {
      const card = practiceCards[i]!;
      const testid = await card.getAttribute('data-testid');
      const itemId = testid!.replace('practice-card-', '');
      await page.getByTestId(`practice-option-${itemId}-A`).check();
      await page.getByTestId(`practice-submit-${itemId}`).click();
      await expect(page.getByTestId(`practice-result-${itemId}`)).toBeVisible();
    }
    await expect(page.getByTestId('inline-mastery-summary')).toBeVisible();

    // 7. 标记完成 → 触发重排 → 核对服务端状态变化
    await page.getByTestId('action-complete').click();
    const selfcheckSection = page.getByTestId('selfcheck-section');
    if ((await selfcheckSection.count()) > 0) {
      const scCard = selfcheckSection.locator('[data-testid^="practice-card-"]').first();
      if ((await scCard.count()) > 0) {
        const scTestid = await scCard.getAttribute('data-testid');
        const scId = scTestid!.replace('practice-card-', '');
        await page.getByTestId(`practice-option-${scId}-A`).check();
        await page.getByTestId(`practice-submit-${scId}`).click();
        await expect(page.getByTestId(`practice-result-${scId}`)).toBeVisible();
      }
    }

    const afterStateRes = await request.get(`${API_URL}/api/v1/courses/${courseId}/state`, {
      headers: { authorization: `Bearer ${userId}` },
    });
    const afterState = (await afterStateRes.json()) as {
      examDate?: string;
      scopeText?: string;
      done: string[];
      nodeStates: Record<string, { p: number; source: string; updatedAt: string }>;
    };
    const pAfter = afterState.nodeStates[firstNodeId]?.p ?? 0;
    expect(pAfter).toBeGreaterThan(pBefore);
    expect(afterState.done).toContain(firstNodeId);

    // 回到计划页确认重排结果可见
    await page.goto(`/c/${courseId}/plan`);
    await page.getByTestId('expected-bar').waitFor({ state: 'visible', timeout: 20_000 });
    const learningCompleteMs = Date.now() - t0;

    // 8. 关闭并重启浏览器上下文（模拟同设备关闭重启恢复）
    await ctx1.close();
    ctx2 = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await ctx2.addInitScript((uid) => {
      window.localStorage.setItem('examgraph.subject', uid);
      window.localStorage.setItem(
        'examgraph.settings.v1',
        JSON.stringify({ subject: uid, aiExplainEnabled: true }),
      );
    }, userId);
    const page2 = await ctx2.newPage();
    await page2.goto(`/c/${courseId}/setup`);
    await expect(page2.getByTestId('scope-text')).toHaveValue('重点掌握子网掩码与核心机制');
    await ctx2.close();

    // 9. 第二台独立空白设备（仅凭同一账号 subject 登录，零隐私/进度/本地缓存复制）核对服务端恢复
    ctx3 = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await ctx3.addInitScript((uid) => {
      window.localStorage.setItem(
        'examgraph.settings.v1',
        JSON.stringify({ subject: uid, privacyAck: false }),
      );
    }, userId);
    const page3 = await ctx3.newPage();
    await page3.goto(`/c/${courseId}/plan`);
    await page3.getByTestId('expected-bar').waitFor({ state: 'visible', timeout: 20_000 });
    await page3.goto(`/c/${courseId}/setup`);
    await expect(page3.getByTestId('exam-date')).toHaveValue('2026-12-28');
    await expect(page3.getByTestId('scope-text')).toHaveValue('重点掌握子网掩码与核心机制');
    const device2State = (await (
      await request.get(`${API_URL}/api/v1/courses/${courseId}/state`, {
        headers: { authorization: `Bearer ${userId}` },
      })
    ).json()) as {
      done: string[];
      nodeStates: Record<string, { p: number; source: string }>;
    };
    expect(device2State.done).toContain(firstNodeId);
    expect(device2State.nodeStates[firstNodeId]?.p).toBeCloseTo(pAfter, 6);
    const recoveryCompleteMs = Date.now() - t0;

    writeFileSync(
      join(OUT_DIR, `timings-${browserName}.json`),
      `${JSON.stringify(
        {
          mode: 'external-stub',
          browser: browserName,
          courseId,
          jobId,
          pptxSha256,
          firstNodeId,
          pBefore,
          pAfter,
          uploadAcceptedMs,
          graphReadyMs,
          bannerVisibleMs,
          firstLectureReadyMs,
          totalDoneMs,
          learningCompleteMs,
          recoveryCompleteMs,
          ciWithin20Min: recoveryCompleteMs <= 20 * 60 * 1000,
          stubWithin12Min: firstLectureReadyMs <= 12 * 60 * 1000,
        },
        null,
        2,
      )}\n`,
      'utf8',
    );
  } finally {
    await ctx2?.close().catch(() => {});
    await ctx3?.close().catch(() => {});
    await ctx1.close().catch(() => {});
    await request.post(`${API_URL}/__qa01/cleanup-user`, { data: { userId } }).catch(() => {});
  }
});
