import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import webTestConfig from '../apps/web/vitest.config.js';
import { workspaceAlias } from '../vitest.shared.js';

const workflow = readFileSync(
  new URL('../.github/workflows/ci.yml', import.meta.url),
  'utf8',
).replace(/\r\n/g, '\n');
const jobs = workflow
  .split('\njobs:\n')[1]!
  .split(/^ {2}(?=[a-z][\w-]*:\s*$)/m)
  .slice(1);

describe('CI runtime compatibility', () => {
  it('Web 测试解析工作区源码，无需预先生成 dist', () => {
    expect(webTestConfig.resolve?.alias).toEqual(workspaceAlias);
  });

  it('四个 job（含 QA-01 e2e）使用兼容 pnpm 11 的 Node 22 LTS', () => {
    expect(jobs).toHaveLength(4);
    for (const job of jobs) {
      const version = job.match(/node-version: ['"]?(\d+)\.(\d+)\.(\d+)/);
      expect(version, job.split('\n')[0]).not.toBeNull();
      expect(Number(version![1])).toBe(22);
      expect(Number(version![2])).toBeGreaterThanOrEqual(13);
    }
  });

  it('官方 Actions 使用已迁移 Node 24 的发行版本', () => {
    for (const job of jobs) {
      expect(job).toContain('actions/checkout@v7.0.1');
      expect(job).toContain('actions/setup-node@v7.2.0');
      expect(job).toContain('pnpm/action-setup@v6.1.1');
    }
  });

  it('安装项目依赖前配置 Node、pnpm 和 frozen lockfile', () => {
    for (const job of jobs) {
      const setup = job.indexOf('actions/setup-node@');
      const pnpm = job.indexOf('pnpm/action-setup@');
      const install = job.indexOf('pnpm install --frozen-lockfile');
      expect(setup).toBeGreaterThan(0);
      expect(pnpm).toBeGreaterThan(setup);
      expect(install).toBeGreaterThan(pnpm);
      expect(job).toContain('cache: true');
    }
  });
});
