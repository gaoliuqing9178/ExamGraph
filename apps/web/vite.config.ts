import { fileURLToPath } from 'node:url';

import vue from '@vitejs/plugin-vue';
import { defineConfig, loadEnv } from 'vite';

const repoRoot = fileURLToPath(new URL('../../', import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, repoRoot, '');
  const apiProxy = env['VITE_API_PROXY'] || 'http://127.0.0.1:4274';
  return {
    plugins: [vue()],
    resolve: {
      alias: {
        '@examgraph/schema': `${repoRoot}packages/schema/src/index.ts`,
        '@examgraph/engine': `${repoRoot}packages/engine/src/index.ts`,
      },
    },
    server: {
      proxy: {
        '/api': apiProxy,
        '/health': apiProxy,
      },
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
    },
  };
});
