import { expect, test } from '@playwright/test';

const MOCK_ORIGIN = 'http://127.0.0.1:4274';

test.beforeEach(async ({ request }) => {
  await request.post(`${MOCK_ORIGIN}/__reset`);
});

test('WEB-02 AC1/AC2：拒绝隐私告知无请求；确认后授权落 settings，2 pptx + 1 pdf 合并为一门课', async ({
  page,
  request,
}) => {
  const coursePosts: unknown[] = [];
  const uploadRequests: string[] = [];
  page.on('request', (req) => {
    const url = req.url();
    if (url.endsWith('/api/v1/courses') && req.method() === 'POST') {
      coursePosts.push(req.postDataJSON());
    }
    if (/\/api\/v1\/courses\/[^/]+\/documents$/u.test(url) && req.method() === 'POST') {
      uploadRequests.push(url);
    }
  });

  await page.goto('/new');
  await page.setInputFiles('[data-testid="upload-input"]', [
    { name: 'a.pptx', mimeType: 'application/octet-stream', buffer: Buffer.from('pptx-a') },
    { name: 'b.pptx', mimeType: 'application/octet-stream', buffer: Buffer.from('pptx-b') },
    { name: 'c.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 fake') },
  ]);
  await expect(page.getByTestId('upload-file')).toHaveCount(3);

  await page.getByTestId('course-name').fill('计算机网络');
  await page.getByTestId('exams-text').fill('2024 真题');
  await page.getByTestId('scope-text').fill('第 1–4 章');
  await page.getByTestId('homework-text').fill('作业 2');
  await page.getByTestId('license-ack').check();

  await page.getByTestId('submit-upload').click();
  const modal = page.getByTestId('privacy-modal');
  await expect(modal).toBeVisible();
  const notice = await page.getByTestId('privacy-notice-text').textContent();
  expect(notice).toContain('文字与部分图片');
  expect(notice).toContain('不用于训练');
  expect(notice).toContain('仅你可见');
  expect(notice).toContain('可随时删除');

  await page.getByTestId('privacy-cancel').click();
  await expect(modal).toBeHidden();
  expect(coursePosts).toHaveLength(0);
  expect(uploadRequests).toHaveLength(0);
  const afterReject = (await (await request.get(`${MOCK_ORIGIN}/__state`)).json()) as {
    courses: unknown[];
    documents: unknown[];
  };
  expect(afterReject.courses).toHaveLength(0);
  expect(afterReject.documents).toHaveLength(0);

  await page.getByTestId('submit-upload').click();
  await expect(modal).toBeVisible();
  await expect(page.getByTestId('privacy-confirm')).toBeDisabled();
  await page.getByTestId('privacy-ack-checkbox').check();
  await expect(page.getByTestId('privacy-confirm')).toBeEnabled();
  await page.getByTestId('privacy-confirm').click();

  await expect(page).toHaveURL(/\/c\/c_1\/import\/j_1$/u);
  expect(coursePosts).toHaveLength(1);
  expect(coursePosts[0]).toEqual({ name: '计算机网络', licenseAck: true });
  expect(uploadRequests).toHaveLength(3);

  const mockState = (await (await request.get(`${MOCK_ORIGIN}/__state`)).json()) as {
    courses: { name: string; status: string }[];
    documents: { courseId: string; kind: string }[];
    states: Record<string, unknown>;
  };
  expect(mockState.courses).toHaveLength(1);
  expect(mockState.courses[0]).toMatchObject({ name: '计算机网络', status: 'parsing' });
  expect(mockState.documents).toEqual([
    { id: 'd_1', courseId: 'c_1', kind: 'pptx' },
    { id: 'd_2', courseId: 'c_1', kind: 'pptx' },
    { id: 'd_3', courseId: 'c_1', kind: 'pdf' },
  ]);
  expect(mockState.documents.map((doc) => doc.kind)).toEqual(['pptx', 'pptx', 'pdf']);

  const settings = await page.evaluate(() =>
    JSON.parse(window.localStorage.getItem('examgraph.settings.v1') ?? '{}'),
  );
  expect(settings).toMatchObject({ privacyAck: true, privacyAckVersion: 'v1' });
  expect(settings.privacyAckSubject).toBe(settings.subject);

  await page.goto('/');
  await expect(page.getByTestId('course-card')).toHaveCount(1);
  await expect(page.getByTestId('course-card').first()).toContainText('计算机网络');
  await expect(page.getByTestId('course-status').first()).toHaveText('解析中');
  await expect(page.getByTestId('course-progress-ring').first()).toHaveAttribute(
    'data-progress',
    '50',
  );
});

test('WEB-02 AC3：上传 .ppt 旧格式给出「请另存为 .pptx」可读错误且不发起上传', async ({ page }) => {
  const uploads: string[] = [];
  page.on('request', (req) => {
    if (/\/api\/v1\/courses\/[^/]+\/documents$/u.test(req.url())) uploads.push(req.url());
  });
  await page.goto('/new');
  await page.setInputFiles('[data-testid="upload-input"]', [
    { name: 'legacy.ppt', mimeType: 'application/vnd.ms-powerpoint', buffer: Buffer.from('old') },
  ]);
  await expect(page.getByText(/请另存为 \.pptx/u).first()).toBeVisible();
  await expect(page.getByTestId('upload-file')).toHaveCount(0);
  await expect(page.getByTestId('file-errors')).toContainText('请另存为 .pptx');
  expect(uploads).toHaveLength(0);
});

test('WEB-04 AC1–AC3：目标分联动 p′/margin、预算下限校验、保存后刷新仍在', async ({ page }) => {
  await page.goto('/c/c_1/setup');
  await expect(page.getByTestId('target-80')).toBeChecked();
  await expect(page.getByTestId('p-post')).toHaveText('0.85');
  await expect(page.getByTestId('margin')).toHaveText('0');

  for (const [target, pPost, margin] of [
    [60, '0.70', '5'],
    [80, '0.85', '0'],
    [90, '0.92', '0'],
  ] as const) {
    await page.getByTestId(`target-${target}`).check();
    await expect(page.getByTestId('p-post')).toHaveText(pPost);
    await expect(page.getByTestId('margin')).toHaveText(margin);
  }

  await page.getByTestId('budget-minutes').fill('20');
  await expect(page.getByTestId('budget-error')).toContainText('30 分钟');
  await expect(page.getByTestId('save-settings')).toBeDisabled();

  await page.getByTestId('target-90').check();
  await page.getByTestId('exam-date').fill('2026-12-23');
  await page.getByTestId('scope-text').fill('第 1–4 章；重点 CIDR 子网划分');
  await page.getByTestId('budget-date').fill('2026-12-22');
  await page.getByTestId('budget-minutes').fill('45');
  await expect(page.getByTestId('budget-error')).toBeHidden();
  await expect(page.getByTestId('save-settings')).toBeEnabled();
  await page.getByTestId('save-settings').click();
  await expect(page.getByTestId('save-status')).toHaveText('设置已保存');

  await page.reload();
  await expect(page.getByTestId('target-90')).toBeChecked();
  await expect(page.getByTestId('p-post')).toHaveText('0.92');
  await expect(page.getByTestId('exam-date')).toHaveValue('2026-12-23');
  await expect(page.getByTestId('scope-text')).toHaveValue('第 1–4 章；重点 CIDR 子网划分');
  await expect(page.getByTestId('budget-date')).toHaveValue('2026-12-22');
  await expect(page.getByTestId('budget-minutes')).toHaveValue('45');
});
