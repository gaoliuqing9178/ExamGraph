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
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
