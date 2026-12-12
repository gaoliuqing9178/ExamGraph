import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config';

import { workspaceAlias } from '../../vitest.shared.js';

export default defineConfig({
  plugins: [vue()],
  resolve: { alias: workspaceAlias },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'jsdom',
  },
});
