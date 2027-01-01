import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import {
  type FeatureItem,
  parseFeatureIds,
  REPO_ROOT,
  runCli,
  selectFeatures,
} from './workflow-manifest.js';

export interface PlannedCommand {
  command: 'pnpm';
  args: string[];
}

// 只规划清单声明的工作区及专项检查，不把 AC 的自然语言 check 当作命令执行。
export function planScopeChecks(features: readonly FeatureItem[]): PlannedCommand[] {
  const commands = new Map<string, PlannedCommand>();
  const add = (...args: string[]) => commands.set(args.join(' '), { command: 'pnpm', args });
  const test = (pkg: string) => add('--filter', `@examgraph/${pkg}`, 'test');
  for (const feature of features) {
    const { id, owner, artifacts, specRefs } = feature;
    const area = id.split('-')[0];
    const workspaces = new Set<string>();
    for (const path of [...owner.split(/\s*\+\s*/), ...artifacts]) {
      const match = /^(apps|packages)\/([a-z0-9-]+)(?:\/|$)/.exec(path);
      if (!match) continue;
      const [, folder, name] = match;
      if (!folder || !name || !existsSync(join(REPO_ROOT, folder, name, 'package.json'))) {
        throw new Error(`${id} 工作区不存在：${path}`);
      }
      workspaces.add(name);
    }
    if (area === 'SCHEMA' || specRefs.some((ref) => ref.startsWith('§3.'))) {
      test('schema');
      add('schema:check');
    }
    // 兜底覆盖没有列出工作区路径的基准项。
    if (area === 'ENGINE') workspaces.add('engine');
    if (area === 'TRACK') workspaces.add('eval');
    for (const name of workspaces) {
      if (name === 'web') add('--filter', '@examgraph/web', 'typecheck');
      test(name);
    }
    if (area === 'DB' || area === 'API') {
      test('db');
      add('db:check');
    }
    if (['PARSE-01', 'PARSE-09'].includes(id)) test('api');
    if (['PARSE-08', 'PARSE-09', 'PARSE-11'].includes(id)) add('test:parsers', '--no-write');
    if (id === 'ENGINE-06') add('bench:engine', '--no-write');
    if (id === 'TRACK-01') {
      add('exec', 'vitest', 'run', 'scripts/track01-manifest.test.ts');
      add('track01:kappa');
    }
    if (['INFRA', 'QA', 'GATE', 'OPS'].includes(area ?? '')) {
      add('build');
      add('check:boundaries');
      add('check:strict');
      add('check:strict', '--negative');
    } else if (!workspaces.size && area !== 'SCHEMA') {
      throw new Error(`${id} 缺少工作区映射，请核对 owner/artifacts 并运行 pnpm verify`);
    }
  }
  return [...commands.values()];
}

function main(): void {
  const { values } = parseArgs({
    options: { features: { type: 'string' }, 'dry-run': { type: 'boolean' } },
  });
  const ids = parseFeatureIds(values.features);
  const commands = planScopeChecks(selectFeatures(ids));
  console.log(`局部预检 ${ids.join(', ')}（不替代 pnpm verify、逐 AC 取证或独立 QA）`);
  for (const c of commands) console.log([c.command, ...c.args].join(' '));
  if (values['dry-run']) return;

  // 由 pnpm 脚本提供真正的 JS 入口，避免 Windows 无 shell 执行 .cmd 报 EINVAL。
  const pnpm = process.env.npm_execpath;
  if (!pnpm) throw new Error('请从仓库根目录运行 pnpm verify:scope --features <ID>');
  for (const { args } of commands) {
    const result = spawnSync(process.execPath, [pnpm, ...args], {
      cwd: REPO_ROOT,
      stdio: 'inherit',
    });
    if (result.error) throw result.error;
    if (result.status !== 0) {
      console.error(`预检中止：pnpm ${args.join(' ')} (${result.status ?? result.signal})`);
      process.exitCode = result.status ?? 1;
      return;
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) runCli(main);
