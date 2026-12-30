import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from './apps/web/node_modules/@playwright/test/index.mjs';

const REPO_ROOT = dirname(fileURLToPath(import.meta.url));
const API_PORT = Number(process.env['QA01_API_PORT'] ?? 3299);
const WEB_PORT = Number(process.env['QA01_WEB_PORT'] ?? 4399);
const API_URL = `http://127.0.0.1:${API_PORT}`;
const WEB_URL = `http://127.0.0.1:${WEB_PORT}`;

export default defineConfig({
  testDir: './e2e',
  testMatch: /full-learning-journey\.spec\.ts$/u,
  timeout: 180_000,
  expect: { timeout: 25_000 },
  fullyParallel: false,
  workers: 1,
  outputDir: resolve(REPO_ROOT, 'test-results/qa01'),
  reporter: [
    ['list'],
    ['json', { outputFile: resolve(REPO_ROOT, 'test-results/qa01/report.json') }],
    ['html', { outputFolder: resolve(REPO_ROOT, 'playwright-report/qa01'), open: 'never' }],
  ],
  use: {
    baseURL: WEB_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    viewport: { width: 1280, height: 800 },
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
    },
  ],
  webServer: [
    {
      command: 'pnpm exec tsx e2e/qa01-api-server.ts',
      cwd: REPO_ROOT,
      url: `${API_URL}/__qa01/health`,
      reuseExistingServer: !process.env['CI'],
      timeout: 60_000,
      env: {
        ...process.env,
        QA01_API_PORT: String(API_PORT),
        DATABASE_URL:
          process.env['EXAMGRAPH_TEST_DATABASE_URL'] ??
          process.env['DATABASE_URL'] ??
          'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph',
      },
    },
    {
      command: `pnpm --filter @examgraph/web dev --host 127.0.0.1 --port ${WEB_PORT} --strictPort`,
      cwd: REPO_ROOT,
      url: WEB_URL,
      reuseExistingServer: !process.env['CI'],
      timeout: 120_000,
      env: {
        ...process.env,
        VITE_API_PROXY: API_URL,
      },
    },
  ],
});
