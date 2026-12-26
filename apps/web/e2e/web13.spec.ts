import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const SHOT_DIR = join(process.cwd(), '..', '..', '.tmp', 'workflow', 'web13-shots');
mkdirSync(SHOT_DIR, { recursive: true });

function seedSession(page: Page) {
  return page.addInitScript(() => {
    localStorage.setItem('examgraph.subject', 'u_web13');
    localStorage.setItem('examgraph.settings', JSON.stringify({ aiExplainEnabled: true }));
    localStorage.setItem(
      'examgraph.privacyAck',
      JSON.stringify({ acknowledged: true, version: 'v1' }),
    );
  });
}

const FLOW_SPEC = {
  nodeId: 'n1',
  kind: 'flow',
  title: '路由表查找流程',
  caption: '展示按 layout 坐标定位、悬浮详情与高亮边。',
  nodes: [
    { id: 'a', label: '读取目的地址', shape: 'circle', detail: '提取目的 IPv4 地址' },
    { id: 'b', label: '最长前缀匹配', shape: 'diamond', detail: '比较掩码长度' },
    { id: 'c', label: '转发分组', shape: 'rect', detail: '按下一跳转发' },
  ],
  edges: [
    { from: 'a', to: 'b', style: 'solid', arrow: 'normal' },
    { from: 'b', to: 'c', label: '是', style: 'solid', arrow: 'normal' },
  ],
  layout: {
    nodes: {
      a: { x: 28, y: 40, w: 96, h: 96 },
      b: { x: 208, y: 36, w: 160, h: 104 },
      c: { x: 452, y: 64, w: 140, h: 48 },
    },
  },
  evidence: [{ docId: 'doc1', page: 12, blocks: ['b1'] }, { docId: 'doc1', page: 14, blocks: ['b2'] }],
  status: 'verified',
};

const COMPARE_SPEC = {
  nodeId: 'n2',
  kind: 'compare',
  title: 'IPv4 vs IPv6 对比',
  caption: '按 group 分列对比关键差异。',
  groups: [
    { id: 'ipv4', label: 'IPv4' },
    { id: 'ipv6', label: 'IPv6' },
  ],
  nodes: [
    { id: 'v4-1', label: '32 位地址', shape: 'rect', group: 'ipv4' },
    { id: 'v6-1', label: '128 位地址', shape: 'rect', group: 'ipv6' },
  ],
  edges: [],
  evidence: [{ docId: 'doc1', page: 20, blocks: ['b1'] }],
  status: 'verified',
};

const DEGRADED_SPEC = {
  nodeId: 'n3',
  kind: 'compare',
  title: '链路状态降级',
  caption: '校验未通过（C2 锚定率不足），已降级为步骤与原文依据对比表。',
  groups: [
    { id: 'step', label: '步骤' },
    { id: 'evidence', label: '原文依据' },
  ],
  nodes: [
    { id: 'step-01', label: '读取目的地址', shape: 'rect', group: 'step', detail: '提取目的 IP' },
    { id: 'ev-01', label: '第 12 页 b1', shape: 'note', group: 'evidence' },
    { id: 'step-02', label: '最长前缀匹配', shape: 'rect', group: 'step', detail: '匹配最长掩码' },
    { id: 'ev-02', label: '第 13 页 b2', shape: 'note', group: 'evidence' },
  ],
  edges: [],
  evidence: [{ docId: 'doc1', page: 12, blocks: ['b1'] }],
  status: 'degraded',
};

function makeGraph() {
  return {
    schemaVersion: 2,
    courseId: 'c1',
    name: 'WEB-13 图表测试课',
    license: 'personal',
    docs: [{ docId: 'doc1', name: 'deck.pptx', kind: 'pptx', pages: 20, sha256: 'a'.repeat(64), layoutMismatch: false }],
    chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
    nodes: ['n1', 'n2', 'n3'].map((id, idx) => ({
      id,
      chapterId: 'ch1',
      title: `节点 ${id}`,
      summary: `摘要 ${id}`,
      nodeType: 'concept',
      difficulty: 2,
      pageSpan: { docId: 'doc1', from: 12 + idx, to: 14 + idx },
      minutes: 15,
      weight: { value: 33, confidence: 0.8, shares: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 } },
      evidence: [{ docId: 'doc1', page: 12 + idx, blocks: ['b1'] }],
      terms: [{ term: '路由', def: '转发路径选择' }],
    })),
    edges: [],
    exams: [],
    scope: [],
    homework: [],
    signalSummary: { examCount: 0, hasScope: false, hasHomework: false, overallConfidence: 'low' },
  };
}

function makeLecture(nodeId: string) {
  return {
    nodeId,
    contentHash: `h_${nodeId}`,
    tldr: `${nodeId} 摘要。`,
    outline: [
      { id: 's1', title: '要点一', body: '正文一。', evidence: [{ docId: 'doc1', page: 12, blocks: ['b1'] }] },
      { id: 's2', title: '要点二', body: '正文二。', evidence: [{ docId: 'doc1', page: 12, blocks: ['b1'] }] },
      { id: 's3', title: '要点三', body: '正文三。', evidence: [{ docId: 'doc1', page: 12, blocks: ['b1'] }] },
    ],
    pitfalls: ['误区一', '误区二'],
    selfCheck: ['自检一', '自检二', '自检三'],
    sourceCoverage: 0.9,
    status: 'verified',
  };
}

async function mockCommonRoutes(page: Page) {
  const graph = makeGraph();
  await page.route('**/api/v1/courses/c1/graph', (r) => r.fulfill({ status: 200, json: graph }));
  await page.route('**/api/v1/courses/c1/state', (r) => {
    if (r.request().method() === 'GET') {
      return r.fulfill({
        status: 200,
        json: { courseId: 'c1', userId: 'u_web13', nodeStates: {}, done: [], progress: {} },
      });
    }
    return r.fulfill({
      status: 200,
      json: { courseId: 'c1', userId: 'u_web13', nodeStates: {}, done: [], progress: {} },
    });
  });
  await page.route('**/api/v1/courses/c1/lectures', (r) =>
    r.fulfill({ status: 200, json: { lectures: ['n1', 'n2', 'n3'].map(makeLecture), generatedAtByNode: {} } }),
  );
  await page.route('**/api/v1/courses/c1/lectures/*', (r) => {
    const id = r.request().url().split('/').pop()!;
    return r.fulfill({ status: 200, json: makeLecture(id) });
  });
  await page.route('**/api/v1/courses/c1/audio/*', (r) => r.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND', message: 'none', retryable: false } } }));
  await page.route('**/api/v1/courses/c1/quiz*', (r) => r.fulfill({ status: 200, json: [] }));
  await page.route('**/api/v1/courses/c1/events', (r) => r.fulfill({ status: 204 }));
}

test('WEB-13 AC1–AC4：坐标误差<2px、compare表格、degraded截图、SSE冷加载原地替换与>=2x PNG导出', async ({ page }) => {
  await seedSession(page);
  await mockCommonRoutes(page);

  // AC3：n1 首次返回 202 pending(jobId)，SSE 推送 asset_ready 后原地替换为 FLOW_SPEC
  let n1Ready = false;
  await page.route('**/api/v1/courses/c1/diagrams/n1*', (r) => {
    if (!n1Ready) {
      return r.fulfill({ status: 202, json: { status: 'pending', jobId: 'j_diag_1' } });
    }
    return r.fulfill({
      status: 200,
      headers: {
        'x-diagram-seq': '0',
        'x-diagram-status': 'verified',
        'x-diagram-anchor-hits': '2',
        'x-diagram-anchor-total': '2',
      },
      json: FLOW_SPEC,
    });
  });
  await page.route('**/api/v1/jobs/j_diag_1/events', async (r) => {
    await new Promise((res) => setTimeout(res, 600));
    n1Ready = true;
    await r.fulfill({
      status: 200,
      headers: { 'content-type': 'text/event-stream; charset=utf-8' },
      body: `event: asset_ready\nid: 1\ndata: ${JSON.stringify({ kind: 'diagram', nodeId: 'n1', seq: 0, url: '/api/v1/courses/c1/diagrams/n1?seq=0' })}\n\n`,
    });
  });
  await page.route('**/api/v1/courses/c1/diagrams/n2*', (r) =>
    r.fulfill({ status: 200, headers: { 'x-diagram-seq': '0', 'x-diagram-anchor-hits': '2', 'x-diagram-anchor-total': '2' }, json: COMPARE_SPEC }),
  );
  await page.route('**/api/v1/courses/c1/diagrams/n3*', (r) =>
    r.fulfill({ status: 200, headers: { 'x-diagram-seq': '0', 'x-diagram-status': 'degraded', 'x-diagram-anchor-hits': '0', 'x-diagram-anchor-total': '0' }, json: DEGRADED_SPEC }),
  );

  // 1. 打开 n1 → 切图表 tab → 捕获冷加载截图
  await page.goto('/c/c1/learn/n1');
  await page.getByTestId('tab-diagram').click();
  await expect(page.getByTestId('diagram-loading')).toBeVisible();
  await page.screenshot({ path: join(SHOT_DIR, 'ac3-loading.png') });

  // 2. 等待 SSE 原地替换为图形并捕获截图
  await expect(page.getByTestId('diagram-viewport')).toBeVisible({ timeout: 5000 });
  await page.screenshot({ path: join(SHOT_DIR, 'ac3-ready.png') });

  // 3. AC1：校验 DOM 节点像素坐标相对于 stage 左上角误差 < 2px
  const posErrors = await page.evaluate((expected) => {
    const stage = document.querySelector('[data-testid="diagram-stage"]') as HTMLElement;
    const sRect = stage.getBoundingClientRect();
    const transform = getComputedStyle(stage).transform;
    const scaleMatch = /matrix\(([\d.]+),/.exec(transform);
    const scale = scaleMatch ? Number(scaleMatch[1]) : 1;
    const errs: Record<string, number> = {};
    for (const [id, box] of Object.entries(expected)) {
      const el = document.querySelector(`.diagram-node[data-node-id="${id}"]`) as HTMLElement;
      const r = el.getBoundingClientRect();
      const relX = (r.left - sRect.left) / scale;
      const relY = (r.top - sRect.top) / scale;
      const relW = r.width / scale;
      const relH = r.height / scale;
      errs[id] = Math.max(
        Math.abs(relX - box.x),
        Math.abs(relY - box.y),
        Math.abs(relW - box.w),
        Math.abs(relH - box.h),
      );
    }
    return errs;
  }, FLOW_SPEC.layout.nodes);
  for (const [id, err] of Object.entries(posErrors)) {
    expect(err, `node ${id} layout error`).toBeLessThan(2);
  }

  // 4. AC4：触发 PNG 导出并校验分辨率 ≥ 2x
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('diagram-export-png').click(),
  ]);
  const dlPath = join(SHOT_DIR, 'ac4-exported.png');
  await download.saveAs(dlPath);
  const pngBytes = readFileSync(dlPath);
  // PNG IHDR width/height at offsets 16..24 (big-endian uint32)
  const pngW = pngBytes.readUInt32BE(16);
  const pngH = pngBytes.readUInt32BE(20);
  expect(pngW).toBeGreaterThanOrEqual(520 * 2);
  expect(pngH).toBeGreaterThanOrEqual(200 * 2);
  writeFileSync(join(SHOT_DIR, 'png-dims.json'), JSON.stringify({ pngW, pngH }, null, 2));

  // 5. AC1 compare 表格
  await page.goto('/c/c1/learn/n2');
  await page.getByTestId('tab-diagram').click();
  const headers = await page.locator('[data-testid="diagram-compare-table"] th').allTextContents();
  expect(headers).toEqual(['IPv4', 'IPv6']);
  await page.screenshot({ path: join(SHOT_DIR, 'ac1-compare.png') });

  // 6. AC2 degraded 分步列表 + 对比表
  await page.goto('/c/c1/learn/n3');
  await page.getByTestId('tab-diagram').click();
  await expect(page.getByTestId('diagram-degraded-banner')).toBeVisible();
  await expect(page.getByTestId('diagram-step-list').locator('li')).toHaveCount(2);
  await page.screenshot({ path: join(SHOT_DIR, 'ac2-degraded.png') });
});

test('WEB-13 交互回归：背景拖拽平移、缩放fit、悬浮detail、高亮边、SVG导出、L2变体上限、D9-4不适用与跨课程隔离', async ({ page }) => {
  await seedSession(page);
  await mockCommonRoutes(page);

  const variantPosts: unknown[] = [];
  let c2DiagramRequested = false;

  await page.route('**/api/v1/courses/c2/graph', (r) =>
    r.fulfill({ status: 200, json: { ...makeGraph(), courseId: 'c2', name: '第二门课' } }),
  );
  await page.route('**/api/v1/courses/c2/state', (r) =>
    r.fulfill({ status: 200, json: { courseId: 'c2', userId: 'u_web13', nodeStates: {}, done: [], progress: {} } }),
  );
  await page.route('**/api/v1/courses/c2/lectures', (r) =>
    r.fulfill({ status: 200, json: { lectures: ['n1', 'n2', 'n3'].map(makeLecture), generatedAtByNode: {} } }),
  );
  await page.route('**/api/v1/courses/c2/lectures/*', (r) => {
    const id = r.request().url().split('/').pop()!;
    return r.fulfill({ status: 200, json: makeLecture(id) });
  });
  await page.route('**/api/v1/courses/c2/audio/*', (r) =>
    r.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND', message: 'none', retryable: false } } }),
  );
  await page.route('**/api/v1/courses/c2/quiz*', (r) => r.fulfill({ status: 200, json: [] }));
  await page.route('**/api/v1/courses/c2/events', (r) => r.fulfill({ status: 204 }));
  await page.route('**/api/v1/courses/c2/diagrams/n1*', (r) => {
    c2DiagramRequested = true;
    return r.fulfill({
      status: 200,
      headers: { 'x-diagram-seq': '0', 'x-diagram-status': 'verified', 'x-diagram-anchor-hits': '0', 'x-diagram-anchor-total': '0' },
      json: { ...COMPARE_SPEC, nodeId: 'n1', title: 'C2 专属图表' },
    });
  });

  let currentSeq = 0;
  await page.route('**/api/v1/courses/c1/diagrams/n1*', (r) => {
    if (r.request().method() === 'POST') {
      variantPosts.push(r.request().postDataJSON());
      currentSeq += 1;
      return r.fulfill({ status: 202, json: { jobId: `j_var_${currentSeq}`, seq: currentSeq, reused: false } });
    }
    const seqNum = currentSeq;
    return r.fulfill({
      status: 200,
      headers: {
        'x-diagram-seq': String(seqNum),
        'x-diagram-status': 'verified',
        'x-diagram-anchor-hits': '0',
        'x-diagram-anchor-total': '0',
      },
      json: { ...FLOW_SPEC, title: seqNum === 0 ? FLOW_SPEC.title : `${FLOW_SPEC.title} (变体 ${seqNum + 1})` },
    });
  });
  await page.route('**/api/v1/jobs/j_var_*/events', (r) => {
    const seqNum = currentSeq;
    return r.fulfill({
      status: 200,
      headers: { 'content-type': 'text/event-stream; charset=utf-8' },
      body: `event: asset_ready\nid: 1\ndata: ${JSON.stringify({ kind: 'diagram', nodeId: 'n1', seq: seqNum })}\n\n`,
    });
  });

  await page.goto('/c/c1/learn/n1');
  await page.getByTestId('tab-diagram').click();
  await expect(page.getByTestId('diagram-viewport')).toBeVisible();

  // D9-4：total=0 显「锚定不适用」，严禁显示 0/0
  const footerText = await page.getByTestId('diagram-attribution').innerText();
  expect(footerText).toContain('锚定不适用');
  expect(footerText).not.toContain('0/0');

  // 1) 背景拖拽平移（祖先存在 data-node-id 时仍必须响应平移）
  const vpBox = (await page.getByTestId('diagram-viewport').boundingBox())!;
  const readTranslate = async () =>
    page.evaluate(() => {
      const m = getComputedStyle(document.querySelector('[data-testid="diagram-stage"]')!).transform;
      const parts = m.match(/matrix\(([^)]+)\)/)?.[1]?.split(',').map((s) => Number(s.trim())) ?? [1, 0, 0, 1, 0, 0];
      return { scale: parts[0] ?? 1, tx: parts[4] ?? 0, ty: parts[5] ?? 0 };
    });

  const beforeDrag = await readTranslate();
  await page.mouse.move(vpBox.x + 16, vpBox.y + vpBox.height - 16);
  await page.mouse.down();
  await page.mouse.move(vpBox.x + 96, vpBox.y + vpBox.height - 56, { steps: 5 });
  await page.mouse.up();
  const afterDrag = await readTranslate();
  expect(Math.round(afterDrag.tx - beforeDrag.tx)).toBe(80);
  expect(Math.round(afterDrag.ty - beforeDrag.ty)).toBe(-40);

  // 按住节点本身不应触发背景拖拽平移
  const nodeBox = (await page.locator('.diagram-node[data-node-id="a"]').boundingBox())!;
  await page.mouse.move(nodeBox.x + nodeBox.width / 2, nodeBox.y + nodeBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(nodeBox.x + nodeBox.width / 2 + 40, nodeBox.y + nodeBox.height / 2 + 20, { steps: 3 });
  await page.mouse.up();
  const afterNodeDrag = await readTranslate();
  expect(Math.round(afterNodeDrag.tx - afterDrag.tx)).toBe(0);
  expect(Math.round(afterNodeDrag.ty - afterDrag.ty)).toBe(0);

  // 2) 滚轮缩放与 fit 复原
  const zoomBefore = await page.getByTestId('diagram-zoom').textContent();
  await page.mouse.move(vpBox.x + vpBox.width / 2, vpBox.y + vpBox.height / 2);
  await page.mouse.wheel(0, -120);
  await expect(page.getByTestId('diagram-zoom')).not.toHaveText(zoomBefore ?? '');
  await page.getByTestId('diagram-fit').click();
  await expect(page.getByTestId('diagram-zoom')).toHaveText(zoomBefore ?? '');

  // 3) 悬浮 detail 与点击高亮相邻边
  await page.locator('.diagram-node[data-node-id="a"]').hover();
  await expect(page.getByTestId('diagram-node-tooltip')).toContainText('提取目的 IPv4 地址');
  await page.locator('.diagram-node[data-node-id="a"]').click();
  await expect(page.locator('.edge-path[data-edge-from="a"][data-edge-to="b"]')).toHaveClass(/highlighted/);
  await expect(page.locator('.edge-path[data-edge-from="b"][data-edge-to="c"]')).toHaveClass(/dimmed/);

  // 4) 导出 SVG
  const [svgDl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('diagram-export-svg').click(),
  ]);
  expect(svgDl.suggestedFilename()).toMatch(/\.svg$/);

  // 5) L2 换一张：1/3 → 2/3 → 3/3 禁用
  const varBtn = page.getByTestId('diagram-variant-btn');
  await expect(varBtn).toContainText('1/3');
  await varBtn.click();
  await expect(varBtn).toContainText('2/3', { timeout: 5000 });
  await varBtn.click();
  await expect(varBtn).toContainText('3/3', { timeout: 5000 });
  await expect(varBtn).toBeDisabled();
  expect(variantPosts).toEqual([{ variant: true }, { variant: true }]);

  // 6) 跨课程同 nodeId 缓存隔离（SPA 导航不刷新整页）
  await page.evaluate(() => {
    window.history.pushState({}, '', '/c/c2/learn/n1');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect.poll(() => c2DiagramRequested, { timeout: 5000 }).toBe(true);
  await page.getByTestId('tab-diagram').click();
  await expect(page.locator('.title-row h3')).toHaveText('C2 专属图表');
});
