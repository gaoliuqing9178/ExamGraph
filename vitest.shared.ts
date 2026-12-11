import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));

/**
 * 包间 `@examgraph/*` 导入一律解析到源码，避免"tsc 能过、vitest 报找不到 dist"的错配。
 * 与 tsconfig.base.json 的 paths 保持一致。
 */
export const workspaceAlias = {
  '@examgraph/schema': `${repoRoot}packages/schema/src/index.ts`,
  '@examgraph/db': `${repoRoot}packages/db/src/index.ts`,
  '@examgraph/engine': `${repoRoot}packages/engine/src/index.ts`,
  '@examgraph/docparse': `${repoRoot}packages/docparse/src/index.ts`,
  '@examgraph/docparse/testing/pptx-builder': `${repoRoot}packages/docparse/src/testing/pptx-builder.ts`,
  '@examgraph/docparse/testing/fixtures': `${repoRoot}packages/docparse/src/testing/fixtures.ts`,
  '@examgraph/agent': `${repoRoot}packages/agent/src/index.ts`,
  '@examgraph/media': `${repoRoot}packages/media/src/index.ts`,
  '@examgraph/eval': `${repoRoot}packages/eval/src/index.ts`,
} as const;
