import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4273',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'pnpm dev --host 127.0.0.1 --port 4273 --strictPort',
      url: 'http://127.0.0.1:4273',
      reuseExistingServer: true,
      timeout: 120_000,
    },
    {
      command: 'node e2e/mock-api-server.mjs',
      url: 'http://127.0.0.1:4274/health',
      reuseExistingServer: true,
      timeout: 30_000,
    },
  ],
});
