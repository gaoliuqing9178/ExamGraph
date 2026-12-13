import { fileURLToPath } from 'node:url';

import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

const repoRoot = fileURLToPath(new URL('../../', import.meta.url));

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@examgraph/schema': `${repoRoot}packages/schema/src/index.ts`,
    },
  },
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:5174',
      '/health': 'http://127.0.0.1:5174',
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
