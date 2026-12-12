import { spawnSync } from 'node:child_process';
import { mkdtempSync, unlinkSync, rmdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { planScopeChecks } from './verify-scope.js';
import { type FeatureItem, readFeatureManifest, selectFeatures } from './workflow-manifest.js';

const feature = (id: string, specRefs: string[] = []): FeatureItem => ({
  id,
  day: 'T1',
  track: 'engineering',
  owner: 'test',
  priority: 'P0',
  level: 'L0',
  status: 'todo',
  hours: 1,
  dependsOn: [],
  specRefs,
  summary: '',
  tasks: [],
  acceptance: [],
  artifacts: [],
});

describe('scope verification plan', () => {
  it('为引擎基准只加入一次引擎测试和基准命令', () => {
    const commands = planScopeChecks([feature('ENGINE-06')]);
    const text = commands.map((item) => `${item.command} ${item.args.join(' ')}`).join('\n');
    expect(text).toContain('--filter @examgraph/engine test');
    expect(text).toContain('bench:engine');
    expect(commands).toHaveLength(2);
  });

  it('为 schema 变更附加 schema 漂移检查', () => {
    const commands = planScopeChecks([feature('SCHEMA-01', ['§3.2'])]);
    expect(commands.map((item) => item.args.join(' '))).toEqual([
      '--filter @examgraph/schema test',
      'schema:check',
    ]);
  });

  const plan = (...ids: string[]) =>
    planScopeChecks(selectFeatures(ids)).map((c) => c.args.join(' '));

  it('按清单 owner 和 artifacts 取并集，不漏 API、媒体和评估包，批内去重', () => {
    const commands = plan('AGENT-01', 'AGENT-02', 'AGENT-09', 'ENGINE-06');
    for (const pkg of ['api', 'agent', 'media', 'engine', 'eval']) {
      expect(commands.filter((c) => c === `--filter @examgraph/${pkg} test`)).toHaveLength(1);
    }
    expect(plan('API-01')).toContain('--filter @examgraph/api test');
    expect(plan('TRACK-03')).toContain('--filter @examgraph/web test');
  });

  it('快速检查不覆盖已归档基准或解析矩阵，不拿试标代替主金标', () => {
    expect(plan('ENGINE-06')).toContain('bench:engine --no-write');
    expect(plan('PARSE-11')).toContain('test:parsers --no-write');
    expect(plan('TRACK-02')).not.toContain('track01:kappa');
    expect(plan('TRACK-01')).toContain('track01:kappa');
  });

  it('全清单逐项有方案；错误工作区不能被 pnpm 的零匹配静默跳过', () => {
    for (const f of readFeatureManifest().features) {
      expect(planScopeChecks([f]).length, f.id).toBeGreaterThan(0);
    }
    expect(() =>
      planScopeChecks([{ ...feature('WEB-90'), owner: 'apps/not-a-workspace' }]),
    ).toThrow('not-a-workspace');
  });

  it('CLI 预览不执行；拼错参数不执行；实际执行保留首次失败退出码并停止', ({ onTestFinished }) => {
    const dir = mkdtempSync(join(tmpdir(), 'scope test-'));
    const runner = join(dir, 'pnpm.cjs');
    writeFileSync(runner, "console.log('probe:', process.argv.slice(2)); process.exitCode=17;");
    onTestFinished(() => {
      unlinkSync(runner);
      rmdirSync(dir);
    });
    // Windows 的 spawn 会优先采用大写 NPM_EXECPATH，避免意外调用真实 pnpm。
    const env = { ...process.env };
    for (const key of Object.keys(env)) {
      if (key.toLowerCase() === 'npm_execpath') delete env[key];
    }
    env.npm_execpath = runner;
    const run = (...args: string[]) =>
      spawnSync(
        process.execPath,
        [
          'node_modules/tsx/dist/cli.mjs',
          'scripts/verify-scope.ts',
          '--features',
          'AGENT-01,AGENT-02',
          ...args,
        ],
        { encoding: 'utf8', env },
      );
    const dry = run('--dry-run');
    expect(dry.status).toBe(0);
    expect(dry.stdout).toContain('@examgraph/api');
    expect(dry.stdout).not.toContain('probe:');
    const bad = run('--dryrun');
    expect(bad.status).not.toBe(0);
    expect(bad.stdout).not.toContain('probe:');
    const real = run();
    expect(real.status).toBe(17);
    expect(real.stdout.match(/probe:/g)).toHaveLength(1);
  });
});
