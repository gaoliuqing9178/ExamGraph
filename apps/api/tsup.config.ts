import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/server.ts', 'src/queue.ts', 'src/workers/vision.ts'],
  format: ['esm'],
  target: 'node22',
  dts: true,
  clean: true,
  sourcemap: true,
});
