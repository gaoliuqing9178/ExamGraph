/* global process, fetch, setTimeout, console, localStorage, AbortController, TextDecoder, Buffer */
/**
 * GATE-01 AC1 真实浏览器端到端走查脚本（WEB-02 → WEB-03 SSE → WEB-04 → WEB-05）。
 *
 * 启动真实 Fastify API（生产入口 `apps/api/dist/server.js`，内置默认 `createDefaultIngestJobRunner`）
 * 与 Vite 前端（`VITE_API_PROXY` 指向该 API），连接真实 Postgres 与 `qwen3.8-flash`：
 * 1. WEB-02 (`/new`)：上传主金标 PPTX + 确认授权与隐私弹窗 → 跳转 `/c/:id/import/:jobId`；
 * 2. WEB-03：真实订阅 SSE，观测 S7 `graph-ready-banner`（此时 `sse-status` 非「已完成」）与
 *    最终 S12 `已完成`；记录图谱就绪耗时（门槛 < 12 min）与总耗时；
 * 3. WEB-04 (`/c/:id/setup`)：保存设置并刷新持久读回；
 * 4. WEB-05 (`/c/:id/quiz`)：核对「本次抽样 3 章（共 9 道客观题）」提示、逐章按真实 `qtype`
 *    作答提交 `/grade`（HTTP 200）、完成微测写入掌握度并核对 Postgres 持久数据及 `job_events`。
 *
 * 运行前需先 `pnpm --filter @examgraph/api build` 且环境中存在 `DASHSCOPE_API_KEY`（脚本绝不打印密钥）。
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

function loadEnvLocalIfMissing() {
  const envPath = resolve('.env.local');
  if (!existsSync(envPath)) return;
  for (const rawLine of readFileSync(envPath, 'utf8').split(/\r?\n/u)) {
    const line = rawLine.trim();
    if (line === '' || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/u.test(key)) continue;
    if (process.env[key] !== undefined && process.env[key].trim() !== '') continue;
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

const require = createRequire(import.meta.url);
const { chromium } = require(resolve('apps/web/node_modules/@playwright/test'));
const { Pool } = require(resolve('apps/api/node_modules/pg'));

const API_PORT = 3199;
const WEB_PORT = 4299;
const API_URL = `http://127.0.0.1:${API_PORT}`;
const WEB_URL = `http://127.0.0.1:${WEB_PORT}`;
const DB_URL =
  process.env['EXAMGRAPH_TEST_DATABASE_URL'] ??
  process.env['DATABASE_URL'] ??
  'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph';
const SOURCE_PPTX = resolve(
  'data/presets/tcpip-routing-2026/source/TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx',
);
const OUT_DIR = process.env['GATE01_OUT_DIR']
  ? resolve(process.env['GATE01_OUT_DIR'])
  : resolve('.tmp/workflow/gate01-browser-r4');

async function waitForHttp(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Service not ready: ${url}`);
}

function killProc(proc) {
  if (!proc || proc.killed) return;
  try {
    proc.kill('SIGTERM');
  } catch {
    // ignore
  }
}

async function main() {
  loadEnvLocalIfMissing();
  const isDeepSeek = (process.env['LLM_PROVIDER']?.trim().toLowerCase() || '') === 'deepseek';
  if (isDeepSeek ? !process.env['DEEPSEEK_API_KEY']?.trim() : !process.env['DASHSCOPE_API_KEY']?.trim()) {
    throw new Error(isDeepSeek ? '缺少 DEEPSEEK_API_KEY（不打印密钥）' : '缺少 DASHSCOPE_API_KEY（不打印密钥）');
  }
  mkdirSync(OUT_DIR, { recursive: true });
  const pool = new Pool({ connectionString: DB_URL });
  let createdUserId = null;
  let apiProc;
  let webProc;
  let browser;
  try {
    apiProc = spawn(process.execPath, [resolve('apps/api/dist/server.js')], {
      env: {
        ...process.env,
        PORT: String(API_PORT),
        HOST: '127.0.0.1',
        DATABASE_URL: DB_URL,
        LOG_LEVEL: 'warn',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let apiStderr = '';
    apiProc.stderr.on('data', (chunk) => {
      apiStderr += String(chunk);
    });
    webProc = spawn(
      process.execPath,
      [
        resolve('apps/web/node_modules/vite/bin/vite.js'),
        '--host',
        '127.0.0.1',
        '--port',
        String(WEB_PORT),
        '--strictPort',
      ],
      {
        cwd: resolve('apps/web'),
        env: { ...process.env, VITE_API_PROXY: API_URL },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );

    await waitForHttp(`${API_URL}/health`, 25000);
    await waitForHttp(WEB_URL, 25000);

    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const gradeResponses = [];
    page.on('response', (res) => {
      if (res.url().endsWith('/api/v1/grade')) {
        gradeResponses.push({ status: res.status() });
      }
    });

    const userId = `u_g01b_${Date.now()}`;
    createdUserId = userId;
    await pool.query('insert into public.users(id, email) values($1, $2)', [
      userId,
      `${userId}@test.local`,
    ]);
    await page.addInitScript((uid) => {
      localStorage.setItem('examgraph.subject', uid);
      localStorage.setItem(
        'examgraph.settings.v1',
        JSON.stringify({ subject: uid, aiExplainEnabled: true }),
      );
    }, userId);

    // 1. WEB-02：上传真实主金标 PPTX
    await page.goto(`${WEB_URL}/new`);
    await page.setInputFiles('[data-testid="upload-input"]', SOURCE_PPTX);
    await page.getByTestId('course-name').fill('GATE-01 真实浏览器走查课');
    await page.getByTestId('license-ack').check();
    await page.getByTestId('submit-upload').click();
    await page.getByTestId('privacy-ack-checkbox').check();
    const uploadStart = Date.now();
    await page.getByTestId('privacy-confirm').click();

    await page.waitForURL(/\/c\/[^/]+\/import\/[^/]+$/u, { timeout: 60000 });
    const uploadAcceptedMs = Date.now() - uploadStart;
    const urlMatch = /\/c\/([^/]+)\/import\/([^/]+)$/u.exec(page.url());
    if (!urlMatch) throw new Error(`Unexpected import URL: ${page.url()}`);
    const [, courseId, jobId] = urlMatch;

    // 并行订阅真实 SSE 流，逐条记录到 sse-events.log 并精确捕捉首篇讲义就绪耗时（§6.2）
    let firstLectureReadyMs = null;
    const sseLines = [];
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
            sseLines.push(`[+${Date.now() - uploadStart}ms] ${line}`);
            if (line.startsWith('event:')) {
              currentEvent = line.slice(6).trim();
            } else if (line.startsWith('data:') && currentEvent === 'asset_ready' && firstLectureReadyMs === null) {
              try {
                const payload = JSON.parse(line.slice(5).trim());
                if (payload?.kind === 'lecture') {
                  firstLectureReadyMs = Date.now() - uploadStart;
                }
              } catch {
                // ignore malformed line
              }
            }
          }
        }
      } catch {
        // aborted after job completion
      }
    })();

    // 2. WEB-03：通过真实 SSE 等待 S7 graph-ready-banner 与最终 S12 done
    // 等待上限放宽至 18 min 以完整测得实际耗时；GATE-01 门槛仍严格按 <= 12 min 判定。
    await page.getByTestId('graph-ready-banner').waitFor({ state: 'visible', timeout: 1080000 });
    const graphReadyMs = Date.now() - uploadStart;
    const statusAtS7 = await page.getByTestId('sse-status').textContent();
    await page.screenshot({ path: join(OUT_DIR, '01-s7-graph-ready.png') });

    await page.getByTestId('sse-status').filter({ hasText: '已完成' }).waitFor({ timeout: 900000 });
    const totalDoneMs = Date.now() - uploadStart;
    await page.screenshot({ path: join(OUT_DIR, '02-s12-done.png') });
    await new Promise((r) => setTimeout(r, 300));
    sseAbort.abort();
    await sseTask;
    writeFileSync(join(OUT_DIR, 'sse-events.log'), `${sseLines.join('\n')}\n`, 'utf8');

    // 3. WEB-04：保存设置并刷新读回
    await page.goto(`${WEB_URL}/c/${courseId}/setup`);
    await page.getByTestId('target-80').check();
    await page.getByTestId('exam-date').fill('2026-12-28');
    await page.getByTestId('scope-text').fill('重点掌握子网掩码与 OSPF');
    await page.getByTestId('budget-date').fill('2026-12-26');
    await page.getByTestId('budget-minutes').fill('90');
    await page.getByTestId('save-settings').click();
    await page.getByTestId('save-status').filter({ hasText: '设置已保存' }).waitFor({ timeout: 15000 });
    await page.reload();
    const reloadedScope = await page.getByTestId('scope-text').inputValue();
    if (!reloadedScope.includes('OSPF')) throw new Error(`Setup not persisted: ${reloadedScope}`);
    await page.screenshot({ path: join(OUT_DIR, '03-setup-saved.png') });

    // 4. WEB-05：完成抽样诊断微测
    await page.goto(`${WEB_URL}/c/${courseId}/quiz`);
    await page.getByTestId('chapter-screen').waitFor({ state: 'visible', timeout: 30000 });
    const sampleNotice = await page.getByTestId('diagnostic-sample-notice').textContent().catch(() => null);
    const chapterCount = await page.getByTestId('chapter-group').count();

    for (let chIdx = 0; chIdx < chapterCount; chIdx += 1) {
      const cards = await page.getByTestId('quiz-question').all();
      for (const card of cards) {
        const qid = await card.getAttribute('data-question-id');
        const qtype = await card.getAttribute('data-qtype');
        if (qtype === 'single_choice') {
          await page.getByTestId(`option-${qid}-A`).check();
        } else if (qtype === 'true_false') {
          await page.getByTestId(`option-${qid}-true`).check();
        } else {
          await page.getByTestId(`numeric-input-${qid}`).fill('1');
        }
      }
      await page.getByTestId('submit-chapter').click();
      await page.getByTestId('grade-result').first().waitFor({ state: 'visible', timeout: 15000 });
      if (chIdx < chapterCount - 1) {
        await page.getByTestId('next-chapter').click();
      }
    }
    await page.getByTestId('finish-quiz').click();
    await page.getByTestId('quiz-complete').waitFor({ state: 'visible', timeout: 15000 });
    await page.screenshot({ path: join(OUT_DIR, '04-quiz-complete.png') });

    // DB 核对
    const eventsRes = await pool.query(
      'select type, payload from job_events where job_id = $1 order by seq asc',
      [jobId],
    );
    const doneCount = eventsRes.rows.filter((r) => r.type === 'done').length;
    const s7Checkpoint = eventsRes.rows.find(
      (r) => r.type === 'checkpoint' && r.payload?.stage === 'S7',
    );
    const monthlyRes = await pool.query(
      'select tokens, chars from api.monthly_usage where user_id = $1',
      [userId],
    );
    const jobRes = await pool.query('select status, checkpoint from public.jobs where id = $1', [
      jobId,
    ]);
    const stateRes = await pool.query(
      `select count(*)::int as n
       from public.user_node_state uns
       join public.nodes n on n.course_id = uns.course_id and n.id = uns.node_id
       where n.course_id = $1`,
      [courseId],
    );
    const quizDbRes = await pool.query(
      'select count(*)::int as n from public.quiz_items where course_id = $1',
      [courseId],
    );
    const audioDbRes = await pool.query(
      'select node_id, status, voice_profile_id, hash from api.node_audio_assets where course_id = $1 order by node_id asc',
      [courseId],
    );
    const diagramDbRes = await pool.query(
      'select node_id, seq, status, svg_key from public.diagrams where course_id = $1 order by node_id asc, seq asc',
      [courseId],
    );
    const lectureDbRes = await pool.query(
      'select node_id, status from public.lectures where course_id = $1 order by node_id asc',
      [courseId],
    );

    const graphApiRes = await fetch(`${API_URL}/api/v1/courses/${courseId}/graph`, {
      headers: { authorization: `Bearer ${userId}` },
    });
    const predictedGraphText = graphApiRes.ok ? await graphApiRes.text() : '';
    const predictedGraphPath = join(OUT_DIR, 'predicted-graph.json');
    if (predictedGraphText) {
      writeFileSync(predictedGraphPath, predictedGraphText, 'utf8');
    }
    let pipelineModels = null;
    if (predictedGraphText) {
      try {
        pipelineModels = JSON.parse(predictedGraphText)?.pipeline?.models ?? null;
      } catch {
        pipelineModels = null;
      }
    }

    const audioHttpChecks = [];
    for (const row of audioDbRes.rows) {
      const r = await fetch(`${API_URL}/api/v1/courses/${courseId}/audio/${encodeURIComponent(row.node_id)}`, {
        headers: { authorization: `Bearer ${userId}` },
      });
      let durationMs = null;
      let segmentCount = null;
      if (r.status === 200) {
        try {
          const data = await r.json();
          durationMs = data?.durationMs ?? null;
          segmentCount = Array.isArray(data?.segments) ? data.segments.length : null;
        } catch {
          // ignore
        }
      }
      audioHttpChecks.push({
        nodeId: row.node_id,
        dbStatus: row.status,
        hash: row.hash,
        httpStatus: r.status,
        durationMs,
        segmentCount,
      });
    }
    const diagramHttpChecks = [];
    let savedSampleSvg = false;
    for (const row of diagramDbRes.rows) {
      const specRes = await fetch(
        `${API_URL}/api/v1/courses/${courseId}/diagrams/${encodeURIComponent(row.node_id)}?seq=${row.seq}`,
        { headers: { authorization: `Bearer ${userId}` } },
      );
      const svgRes = await fetch(
        `${API_URL}/api/v1/courses/${courseId}/diagrams/${encodeURIComponent(row.node_id)}/svg?seq=${row.seq}`,
        { headers: { authorization: `Bearer ${userId}` } },
      );
      let svgBytes = 0;
      if (svgRes.ok) {
        const svgText = await svgRes.text();
        svgBytes = Buffer.byteLength(svgText, 'utf8');
        if (!savedSampleSvg) {
          writeFileSync(join(OUT_DIR, 'sample-diagram.svg'), svgText, 'utf8');
          savedSampleSvg = true;
        }
      }
      diagramHttpChecks.push({
        nodeId: row.node_id,
        seq: row.seq,
        dbStatus: row.status,
        specHttpStatus: specRes.status,
        svgHttpStatus: svgRes.status,
        svgBytes,
      });
    }
    const checkpoint = jobRes.rows[0]?.checkpoint ?? null;
    const checkpointPath = join(OUT_DIR, 'job-checkpoint.json');
    writeFileSync(checkpointPath, `${JSON.stringify(checkpoint, null, 2)}\n`, 'utf8');

    const checkpointUsage = checkpoint?.usage ?? null;
    const jobTokensTotal = checkpointUsage
      ? Number(checkpointUsage.prompt ?? checkpointUsage.promptTokens ?? 0) +
        Number(checkpointUsage.completion ?? checkpointUsage.completionTokens ?? 0)
      : null;
    const monthlyTokensTotal = monthlyRes.rows.reduce((sum, row) => sum + Number(row.tokens ?? 0), 0);
    const monthlyCharsTotal = monthlyRes.rows.reduce((sum, row) => sum + Number(row.chars ?? 0), 0);
    const s10Status = checkpoint?.output?.stats?.s10Status ?? null;
    const s11Status = checkpoint?.output?.stats?.s11Status ?? null;
    const ttsChars = Number(checkpoint?.output?.cost?.chars ?? 0);
    const diagramCount = Number(checkpoint?.output?.stats?.diagramCount ?? 0);
    const degradedDiagramCount = diagramDbRes.rows.filter((r) => r.status === 'degraded').length;
    const stageHashes =
      checkpoint?.output?.stageHashes && typeof checkpoint.output.stageHashes === 'object'
        ? checkpoint.output.stageHashes
        : {};
    const allWarnings = Array.isArray(checkpoint?.output?.warnings)
      ? checkpoint.output.warnings.map(String)
      : [];
    const s4Stats =
      checkpoint?.output?.s4Stats && typeof checkpoint.output.s4Stats === 'object'
        ? checkpoint.output.s4Stats
        : null;
    const s4Warnings = [
      ...allWarnings.filter((w) => w.includes('S4')),
      ...(Array.isArray(s4Stats?.warnings) ? s4Stats.warnings.map(String) : []),
    ].filter((w, idx, arr) => arr.indexOf(w) === idx);
    const attemptsByStep =
      checkpointUsage?.attemptsByStep && typeof checkpointUsage.attemptsByStep === 'object'
        ? checkpointUsage.attemptsByStep
        : {};
    const s4Attempts = Object.prototype.hasOwnProperty.call(attemptsByStep, 'S4')
      ? Number(attemptsByStep['S4'] ?? 0)
      : Object.entries(attemptsByStep)
          .filter(([k]) => k.startsWith('S4:'))
          .reduce((sum, [, v]) => sum + Number(v ?? 0), 0);
    const s4AttemptedLogical =
      typeof s4Stats?.attemptedCalls === 'number'
        ? s4Stats.attemptedCalls
        : Number(s4Stats?.intraCalls ?? 0) +
          Number(s4Stats?.crossCalls ?? 0) +
          Number(s4Stats?.verifyCalls ?? 0);
    const s4Retries = Math.max(0, s4Attempts - s4AttemptedLogical);

    const summary = {
      courseId,
      jobId,
      provider: process.env['LLM_PROVIDER'] || 'dash',
      model: isDeepSeek
        ? process.env['DEEPSEEK_MODEL'] || 'deepseek-flash'
        : process.env['DASHSCOPE_REASONING_MODEL'] || 'qwen3.8-flash',
      s4Model: isDeepSeek
        ? process.env['DEEPSEEK_S4_MODEL'] || process.env['DEEPSEEK_MODEL'] || 'deepseek-flash'
        : process.env['DASHSCOPE_S4_MODEL'] || process.env['DASHSCOPE_REASONING_MODEL'] || 'qwen3.8-flash',
      reasoningEffort: isDeepSeek ? process.env['DEEPSEEK_REASONING_EFFORT'] || 'off' : 'disabled',
      s4CrossMode: process.env['S4_CROSS_MODE'] || 'top5',
      pipelineModels,
      uploadAcceptedMs,
      graphReadyMs,
      firstLectureReadyMs,
      totalDoneMs,
      within12Min: graphReadyMs <= 12 * 60 * 1000,
      statusAtS7,
      s7CheckpointCount: eventsRes.rows.filter(
        (r) => r.type === 'checkpoint' && r.payload?.stage === 'S7',
      ).length,
      hasS7GraphReadyAt: Boolean(
        s7Checkpoint?.payload?.payload?.graphReadyAt ||
        s7Checkpoint?.payload?.payload?.output?.graphReadyAt ||
        s7Checkpoint?.payload?.output?.graphReadyAt ||
        s7Checkpoint?.payload?.graphReadyAt,
      ),
      jobFinalStatus: jobRes.rows[0]?.status,
      doneEventCount: doneCount,
      chapterCount,
      sampleNotice,
      quizDbCount: quizDbRes.rows[0]?.n,
      gradedCount: gradeResponses.length,
      allGrade200: gradeResponses.every((g) => g.status === 200),
      persistedNodeStates: stateRes.rows[0]?.n,
      jobTokensTotal,
      monthlyTokensTotal,
      tokensReconciledExact: jobTokensTotal !== null && jobTokensTotal === monthlyTokensTotal,
      s10Status,
      s11Status,
      ttsChars,
      monthlyCharsTotal,
      charsReconciledExact: ttsChars === monthlyCharsTotal,
      lectureDbCount: lectureDbRes.rows.length,
      audioDbCount: audioDbRes.rows.length,
      audioReadyCount: audioDbRes.rows.filter((r) => r.status === 'ready').length,
      audioFailedCount: audioDbRes.rows.filter((r) => r.status === 'failed').length,
      audioHttpChecks,
      diagramCount,
      degradedDiagramCount,
      diagramDbCount: diagramDbRes.rows.length,
      diagramVerifiedCount: diagramDbRes.rows.filter((r) => r.status === 'verified').length,
      diagramDegradedCount: diagramDbRes.rows.filter((r) => r.status === 'degraded').length,
      diagramHttpChecks,
      monthlyUsageRows: monthlyRes.rows,
      s4Warnings,
      allWarnings,
      s4Stats,
      s4Attempts,
      s4Retries,
      attemptsByStep,
      hashes: {
        sourcePptxSha256: sha256(readFileSync(SOURCE_PPTX)),
        predictedGraphSha256: predictedGraphText ? sha256(predictedGraphText) : null,
        stageCheckpointHashes: stageHashes,
      },
      apiStderrPresent: apiStderr.trim().length > 0,
    };
    writeFileSync(join(OUT_DIR, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    await browser?.close();
    killProc(webProc);
    killProc(apiProc);
    if (createdUserId) {
      await pool.query('delete from public.users where id = $1', [createdUserId]).catch(() => {});
    }
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.stack ?? err.message : String(err));
  process.exit(1);
});
