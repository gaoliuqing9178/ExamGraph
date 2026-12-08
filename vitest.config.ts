import { defineConfig } from 'vitest/config';

/** 根级测试只覆盖 scripts/；各 workspace 的测试由各自的 `pnpm test` 负责。 */
export default defineConfig({
  test: {
    include: ['scripts/**/*.test.ts'],
    environment: 'node',
  },
});
