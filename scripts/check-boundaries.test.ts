import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  GUARDED_PACKAGES,
  SELF_TEST_SOURCES,
  injectAndScan,
  scanRepo,
  scanSource,
} from './check-boundaries.js';

describe('scanSource —— 识别 Node 内置模块引用', () => {
  it.each(SELF_TEST_SOURCES)('夹具 $file 被判违规', ({ source, expectModules }) => {
    const hits = scanSource(source, 'fixture.ts');
    const modules = new Set(hits.map((h) => h.module));
    for (const mod of expectModules) expect(modules).toContain(mod);
  });

  it('报错携带文件、行号与原始代码行', () => {
    const src = "const a = 1;\nimport { readFileSync } from 'node:fs';\n";
    const hits = scanSource(src, 'packages/schema/src/x.ts');

    expect(hits).toHaveLength(1);
    expect(hits[0]?.line).toBe(2);
    expect(hits[0]?.file).toBe('packages/schema/src/x.ts');
    expect(hits[0]?.text).toContain("from 'node:fs'");
  });

  it('Web 标准 API 与注释不误报', () => {
    const clean = [
      '// 这里不能用 node:fs，只能用 fetch',
      "import { unzipSync } from 'fflate';",
      "const res = await fetch('/api');",
      'const buf = new TextDecoder().decode(new Uint8Array());',
      "const h = await crypto.subtle.digest('SHA-256', new Uint8Array());",
    ].join('\n');

    expect(scanSource(clean, 'clean.ts')).toEqual([]);
  });
});

describe('scanRepo —— 真实仓库', () => {
  it('受保护包齐全', () => {
    expect([...GUARDED_PACKAGES]).toEqual(['schema', 'engine', 'docparse']);
  });

  it('当前仓库零违规', () => {
    const result = scanRepo();

    expect(result.totalFiles).toBeGreaterThan(0);
    expect(result.totalViolations).toBe(0);
  });
});

describe('injectAndScan —— 证明脚本真能抓到违规', () => {
  const roots: string[] = [];

  afterEach(() => {
    for (const r of roots) rmSync(r, { recursive: true, force: true });
    roots.length = 0;
  });

  function makeFakeRepo(): string {
    const root = mkdtempSync(join(tmpdir(), 'examgraph-boundary-'));
    roots.push(root);
    for (const pkg of GUARDED_PACKAGES) {
      const src = join(root, 'packages', pkg, 'src');
      mkdirSync(src, { recursive: true });
      writeFileSync(join(src, 'index.ts'), 'export const ok = 1;\n', 'utf8');
    }
    return root;
  }

  it('植入 packages/schema 的 node:fs 引用会被扫出，且探针事后删除', () => {
    const root = makeFakeRepo();

    const { result, probeFile } = injectAndScan('schema', root);
    const schema = result.packages.find((p) => p.pkg === 'schema');

    expect(schema?.violations.length).toBeGreaterThan(0);
    expect(schema?.violations[0]?.module).toBe('fs');
    expect(schema?.violations[0]?.file).toBe(probeFile);
    expect(result.totalViolations).toBeGreaterThan(0);
    expect(() => scanRepo(root)).not.toThrow();
    expect(scanRepo(root).totalViolations).toBe(0);
  });
});
