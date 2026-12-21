import { expect, test, type Page } from '@playwright/test';

async function clickEdge(page: Page, edgeId: string): Promise<void> {
  const path = page.locator(`.vue-flow__edge[data-id="${edgeId}"] .vue-flow__edge-interaction`);
  await expect(path).toBeAttached();
  const box = await path.boundingBox();
  if (box === null) throw new Error(`edge ${edgeId} has no bounding box`);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

test.beforeEach(async ({ request }) => {
  await request.post('http://127.0.0.1:4274/__reset');
});

test('WEB-11 AC1：新增成环先修边被 dry-run 拒绝并弹出包含完整环路径的红色 Toast，不落库', async ({
  page,
  request,
}) => {
  await page.goto('/c/c_graph/graph');
  await expect(page.getByTestId('graph-node')).toHaveCount(6);
  await expect(page.getByTestId('graph-canvas')).toHaveAttribute('data-layout', 'elk');

  // 现有边 b -> a -> c -> e -> f，新增 e -> b 构造环 b→a→c→e→b
  await page.getByTestId('open-add-edge').click();
  await page.getByTestId('add-edge-source').selectOption('e');
  await page.getByTestId('add-edge-target').selectOption('b');
  await page.getByTestId('add-edge-type').selectOption('hard');
  await page.getByTestId('add-edge-why').fill('测试制造循环依赖');
  await page.getByTestId('add-edge-preview').click();

  const errorToast = page.locator('.n-message--error-type');
  await expect(errorToast.first()).toBeVisible();
  await expect(errorToast.first()).toContainText('b→a→c→e→b');
  await expect(page.getByTestId('edge-draft-preview')).toHaveCount(0);

  const backendState = (await (await request.get('http://127.0.0.1:4274/__state')).json()) as {
    states: Record<string, { edits?: { addedEdges?: unknown[] } }>;
  };
  expect(backendState.states['c_graph']?.edits?.addedEdges ?? []).toHaveLength(0);
});

test('WEB-11 AC2/AC3：点击边显示理由/置信度/页码，编辑持久化并在 1 秒内重排', async ({
  page,
  request,
}) => {
  await page.goto('/c/c_graph/graph');
  await expect(page.getByTestId('graph-node')).toHaveCount(6);
  await expect(page.getByTestId('graph-canvas')).toHaveAttribute('data-layout', 'elk');
  await page.waitForTimeout(250);

  // 点击已有边 e6 (e -> f，水平边在 SVG 上 height=0，用真实鼠标点中心坐标)
  await clickEdge(page, 'e6');
  await expect(page.getByTestId('edge-editor')).toBeVisible();
  await expect(page.getByTestId('edge-title')).toContainText('节点 E → 节点 F');
  await expect(page.getByTestId('edge-confidence')).toContainText('90%');
  await expect(page.getByTestId('edge-evidence-pages')).toContainText('第 1 页');

  // 确认边 -> 预览 -> 提交
  await page.getByTestId('edge-action-confirm').click();
  await expect(page.getByTestId('edge-draft-preview')).toBeVisible();
  await page.getByTestId('edge-draft-confirm').click();
  await expect(page.getByTestId('edge-draft-preview')).toHaveCount(0);

  const banner = page.getByTestId('replan-banner');
  await expect(banner).toBeVisible();
  const replanMs = Number(await banner.getAttribute('data-replan-ms'));
  expect(Number.isFinite(replanMs)).toBe(true);
  expect(replanMs).toBeLessThan(1000);

  // 切硬软（e2: hard -> soft）
  await clickEdge(page, 'e2');
  await page.getByTestId('edge-action-toggle-type').click();
  await expect(page.getByTestId('edge-draft-preview')).toBeVisible();
  await page.getByTestId('edge-draft-confirm').click();
  await expect(page.getByTestId('edge-draft-preview')).toHaveCount(0);
  await expect(page.getByTestId('edge-type')).toContainText('软依赖');

  // 反向（e3: b -> c => c -> b）
  await clickEdge(page, 'e3');
  await page.getByTestId('edge-action-reverse').click();
  await expect(page.getByTestId('edge-draft-preview')).toBeVisible();
  await page.getByTestId('edge-draft-confirm').click();
  await expect(page.getByTestId('edge-draft-preview')).toHaveCount(0);
  await expect(page.getByTestId('edge-title')).toContainText('节点 C → 节点 B');

  // 新增合法先修边（b -> d, hard）
  await page.getByTestId('open-add-edge').click();
  await page.getByTestId('add-edge-source').selectOption('b');
  await page.getByTestId('add-edge-target').selectOption('d');
  await page.getByTestId('add-edge-type').selectOption('hard');
  await page.getByTestId('add-edge-why').fill('补充合法前置');
  await page.getByTestId('add-edge-preview').click();
  await expect(page.getByTestId('edge-draft-preview')).toBeVisible();
  await page.getByTestId('edge-draft-confirm').click();
  await expect(page.getByTestId('edge-draft-preview')).toHaveCount(0);

  // 删除边 e4 并刷新验证全部持久化回放
  await clickEdge(page, 'e4');
  await page.getByTestId('edge-action-delete').click();
  await expect(page.getByTestId('edge-draft-preview')).toBeVisible();
  await page.getByTestId('edge-draft-confirm').click();
  await expect(page.getByTestId('edge-draft-preview')).toHaveCount(0);
  await expect(page.locator('.vue-flow__edge[data-id="e4"]')).toHaveCount(0);

  const backendState = (await (await request.get('http://127.0.0.1:4274/__state')).json()) as {
    states: Record<
      string,
      {
        edits?: {
          edges?: Record<string, { action: string; type?: string }>;
          addedEdges?: { source: string; target: string; type: string }[];
        };
      }
    >;
  };
  const savedEdits = backendState.states['c_graph']?.edits;
  expect(savedEdits).toMatchObject({
    edges: {
      e6: { action: 'confirm' },
      e2: { action: 'setType', type: 'soft' },
      e3: { action: 'reverse' },
      e4: { action: 'delete' },
    },
  });
  expect(savedEdits?.addedEdges).toHaveLength(1);
  expect(savedEdits?.addedEdges?.[0]).toMatchObject({ source: 'b', target: 'd', type: 'hard' });

  await page.reload();
  await expect(page.getByTestId('graph-node')).toHaveCount(6);
  await expect(page.locator('.vue-flow__edge[data-id="e4"]')).toHaveCount(0);
  await expect(page.locator('.vue-flow__edge.edge-soft[data-id="e2"]')).toHaveCount(1);
});
