import { defineConfig } from 'vitest/config';

import { workspaceAlias } from '../../vitest.shared.ts';

export default defineConfig({
  resolve: { alias: workspaceAlias },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    // 集成用例要连真实 Postgres；给足时间让迁移跑完
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
