import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

import { expect, it } from 'vitest';

import {
  BENCH_SEED,
  BENCH_SIZES,
  BENCH_BUDGET_RATIOS,
  BENCH_DENSITIES,
  type EngineBenchReport,
} from './bench-engine.js';

it('ENGINE-06 AC4 host command exits nonzero for each equality/overflow report', async () => {
  const root = fileURLToPath(new URL('../../../', import.meta.url));
  const runner = join(root, 'packages/engine/bench/run.ts');
  const loader = join(root, 'node_modules/tsx/dist/cli.mjs');
  const directory = await mkdtemp(join(tmpdir(), 'examgraph-bench-gate-'));
  const path = join(directory, 'report.json');
  const base: EngineBenchReport = {
    version: 1,
    seed: BENCH_SEED,
    iterations: 100,
    cases: BENCH_SIZES.flatMap((size) =>
      BENCH_BUDGET_RATIOS.flatMap((budgetRatio) =>
        (Object.keys(BENCH_DENSITIES) as (keyof typeof BENCH_DENSITIES)[]).map((density) => ({
          size,
          budgetRatio,
          density,
          seed: BENCH_SEED,
          edgeCount: 0,
          taskCount: 1,
          judgmentCount: 1,
          inputDigest: 'a'.repeat(64),
          resultDigest: 'b'.repeat(64),
          schedule: { count: 100, p50: 1, p95: 2, p99: 3 },
          judgment: { count: 100, p50: 1, p95: 2, p99: 3 },
        })),
      ),
    ),
  };
  try {
    for (const [metric, ms, expected] of [
      ['schedule', 99.999, 0],
      ['schedule', 100, 1],
      ['schedule', 100.001, 1],
      ['judgment', 199.999, 0],
      ['judgment', 200, 1],
      ['judgment', 200.001, 1],
    ] as const) {
      const input = structuredClone(base);
      input.cases.find((row) => row.size === 120)![metric] = {
        count: 100,
        p50: 1,
        p95: ms,
        p99: ms + 1,
      };
      await writeFile(path, JSON.stringify(input));
      const result = spawnSync(process.execPath, [loader, runner, '--check', path], {
        cwd: root,
        encoding: 'utf8',
      });
      expect(result.status, `${metric}/${ms}\n${result.stdout}\n${result.stderr}`).toBe(expected);
      if (expected === 1) expect(result.stderr).toContain(metric);
    }
    await writeFile(path, '{}');
    const malformed = spawnSync(process.execPath, [loader, runner, '--check', path], {
      cwd: root,
      encoding: 'utf8',
    });
    expect(malformed.status).toBe(1);
    await writeFile(path, JSON.stringify({ ...base, cases: [] }));
    const empty = spawnSync(process.execPath, [loader, runner, '--check', path], {
      cwd: root,
      encoding: 'utf8',
    });
    expect(empty.status).toBe(1);
    const workflow = await readFile(join(root, '.github/workflows/ci.yml'), 'utf8');
    expect(workflow).toMatch(/run: pnpm bench:engine/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}, 30_000);
