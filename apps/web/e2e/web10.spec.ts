import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

interface GoldGraph {
  nodes: { id: string }[];
  edges: { id: string; source: string; target: string; type: string }[];
}

const GOLD_GRAPH = JSON.parse(
  readFileSync(new URL('../../../data/presets/tcpip-routing-2026/graph.json', import.meta.url), 'utf8'),
) as GoldGraph;

function expectedHighlightIds(nodeId: string): string[] {
  const reverse = new Map<string, string[]>();
  const forward = new Map<string, string[]>();
  for (const edge of GOLD_GRAPH.edges) {
    if (edge.type !== 'hard' && edge.type !== 'soft') continue;
    reverse.set(edge.target, [...(reverse.get(edge.target) ?? []), edge.source]);
    forward.set(edge.source, [...(forward.get(edge.source) ?? []), edge.target]);
  }
  const upstream = new Set<string>();
  const stack = [...(reverse.get(nodeId) ?? [])];
  while (stack.length > 0) {
    const current = stack.pop();
    if (current === undefined || current === nodeId || upstream.has(current)) continue;
    upstream.add(current);
    for (const previous of reverse.get(current) ?? []) stack.push(previous);
  }
  const downstream = new Set(forward.get(nodeId) ?? []);
  return [...new Set([nodeId, ...upstream, ...downstream])].sort();
}

async function highlightedIds(page: Page): Promise<string[]> {
  const ids = await page
    .locator('[data-testid="graph-node"][data-highlighted="true"]')
    .evaluateAll((els) => els.map((el) => el.getAttribute('data-node-id') ?? ''));
  return ids.sort();
}

test('WEB-10 AC1：80 节点画布首次渲染 < 1.5 秒', async ({ page }) => {
  const startedAt = Date.now();
  await page.goto('/c/c_big/graph');
  await expect(page.getByTestId('graph-loading')).toBeHidden();
  await expect(page.getByTestId('graph-node')).toHaveCount(80);
  const wallMs = Date.now() - startedAt;
  const renderMs = Number(await page.getByTestId('graph-canvas').getAttribute('data-render-ms'));
  expect(Number.isFinite(renderMs)).toBe(true);
  expect(renderMs).toBeLessThan(1500);
  expect(wallMs).toBeLessThan(1500);
  const ids = await page
    .getByTestId('graph-node')
    .evaluateAll((els) => els.map((el) => el.getAttribute('data-node-id')));
  expect(new Set(ids).size).toBe(80);
});

test('WEB-10 AC2：点击节点只高亮正确的上下游集合（3 组断言集合相等）', async ({ page, request }) => {
  await request.post('http://127.0.0.1:4274/__reset');
  await page.goto('/c/c_graph/graph');
  await expect(page.getByTestId('graph-node')).toHaveCount(6);

  const cases: { nodeId: string; expected: string[] }[] = [
    { nodeId: 'c', expected: ['a', 'b', 'c', 'e'] },
    { nodeId: 'b', expected: ['a', 'b', 'c'] },
    { nodeId: 'e', expected: ['a', 'b', 'c', 'e', 'f'] },
  ];
  for (const item of cases) {
    await page.locator(`[data-testid="graph-node"][data-node-id="${item.nodeId}"]`).click();
    await expect(page.getByTestId('graph-node').first()).toBeVisible();
    expect(await highlightedIds(page)).toEqual(item.expected);
    await expect(
      page.locator(`[data-testid="graph-node"][data-node-id="${item.nodeId}"]`),
    ).toHaveAttribute('data-selected', 'true');
  }
  await expect(page.locator('[data-testid="graph-node"][data-node-id="d"]')).toHaveAttribute(
    'data-dimmed',
    'true',
  );
});

test('WEB-10 AC2 回归：金标 50 节点图 ELK 布局后可完整 fit 并点击 3 个节点断言集合相等', async ({
  page,
}) => {
  await page.route('**/api/v1/courses/c_gold/graph', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(GOLD_GRAPH) }),
  );
  await page.goto('/c/c_gold/graph');
  await expect(page.getByTestId('graph-node')).toHaveCount(50);
  await expect(page.getByTestId('graph-canvas')).toHaveAttribute('data-layout', 'elk');
  await page.waitForTimeout(200);

  const canvas = await page.getByTestId('graph-canvas').boundingBox();
  expect(canvas).not.toBeNull();
  const clipped = await page.getByTestId('graph-node').evaluateAll((els, box) => {
    if (box === null) return els.length;
    let count = 0;
    for (const el of els) {
      const rect = el.getBoundingClientRect();
      if (rect.right > box.x && rect.x < box.x + box.width && rect.bottom > box.y && rect.y < box.y + box.height) {
        count += 1;
      }
    }
    return els.length - count;
  }, canvas);
  expect(clipped).toBe(0);

  for (const nodeId of ['n-router', 'n-distance-vector', 'n-arp']) {
    await page.locator(`[data-testid="graph-node"][data-node-id="${nodeId}"]`).click();
    expect(await highlightedIds(page)).toEqual(expectedHighlightIds(nodeId));
  }
});

test('WEB-10 AC3/聚合：章级聚合、下钻节级与往返切换不丢选中态', async ({ page, request }) => {
  await request.post('http://127.0.0.1:4274/__reset');
  const stateResponse = await request.post('http://127.0.0.1:4274/api/v1/courses/c_graph/state', {
    data: {
      nodeStates: {
        a: { p: 0.9, source: 'quiz', updatedAt: '2026-12-21T00:00:00Z' },
        b: { p: 0.3, source: 'quiz', updatedAt: '2026-12-21T00:00:00Z' },
        c: { p: 0.8, source: 'quiz', updatedAt: '2026-12-21T00:00:00Z' },
        d: { p: 0.4, source: 'quiz', updatedAt: '2026-12-21T00:00:00Z' },
        e: { p: 0.5, source: 'quiz', updatedAt: '2026-12-21T00:00:00Z' },
        f: { p: 0.6, source: 'quiz', updatedAt: '2026-12-21T00:00:00Z' },
      },
    },
  });
  expect(stateResponse.ok()).toBeTruthy();

  await page.goto('/c/c_graph/graph');
  await expect(page.getByTestId('graph-node')).toHaveCount(6);
  await page.locator('[data-testid="graph-node"][data-node-id="c"]').click();
  expect(await highlightedIds(page)).toEqual(['a', 'b', 'c', 'e']);

  await page.getByTestId('view-chapter').click();
  await expect(page.locator('[data-testid="graph-node"][data-kind="chapter"]')).toHaveCount(2);
  await expect(page.getByTestId('route-view')).toHaveAttribute('data-selected-node', 'c');
  const ch1 = page.locator('[data-testid="graph-node"][data-node-id="chapter:ch1"]');
  const ch2 = page.locator('[data-testid="graph-node"][data-node-id="chapter:ch2"]');
  await expect(ch1).toHaveAttribute('data-weight', '100');
  await expect(ch1).toHaveAttribute('data-mastery', '0.54');
  await expect(ch1).toHaveAttribute('data-cross-hard-out', '1');
  await expect(ch2).toHaveAttribute('data-weight', '200');
  await expect(ch2).toHaveAttribute('data-mastery', '0.575');
  await expect(ch2).toHaveAttribute('data-contains-selected', 'true');

  await ch2.click();
  await expect(page.getByTestId('chapter-detail')).toContainText('第二章 进阶');
  await page.getByTestId('drill-down').click();
  await expect(page.locator('[data-testid="graph-node"]')).toHaveCount(4);
  await expect(
    page.locator('[data-testid="graph-node"][data-node-id="c"]'),
  ).toHaveAttribute('data-selected', 'true');
  expect(await highlightedIds(page)).toEqual(['c', 'e']);

  await page.getByTestId('view-chapter').click();
  await expect(page.getByTestId('route-view')).toHaveAttribute('data-selected-node', 'c');
  await page.getByTestId('view-section').click();
  await expect(page.locator('[data-testid="graph-node"]')).toHaveCount(6);
  await expect(
    page.locator('[data-testid="graph-node"][data-node-id="c"]'),
  ).toHaveAttribute('data-selected', 'true');
  expect(await highlightedIds(page)).toEqual(['a', 'b', 'c', 'e']);
});
