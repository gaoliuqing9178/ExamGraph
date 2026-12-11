/**
 * INFRA-01 AC2 —— 严格模式检查。
 *   tsx scripts/check-strict.ts            # 正向：真实代码零错误
 *   tsx scripts/check-strict.ts --negative # 反向：继承 engine 配置的四个探针必须报指定错误
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const PROBE_NAME = '__strict_probe__.ts';

export const NEGATIVE_CASES: readonly { name: string; code: string; expectCodes: string[] }[] = [
  {
    name: '隐式 any（参数无类型标注）',
    code: 'export function probe(a) {\n  return a;\n}\n',
    expectCodes: ['TS7006'],
  },
  {
    name: 'null 上取属性（strictNullChecks）',
    code: 'export function probe() {\n  const x = null;\n  return x.foo;\n}\n',
    expectCodes: ['TS18047'],
  },
  {
    name: 'noUncheckedIndexedAccess（数组下标可能是 undefined）',
    code: 'export function probe(arr: string[]) {\n  return arr[0].length;\n}\n',
    expectCodes: ['TS2532'],
  },
  {
    name: 'exactOptionalPropertyTypes（可选属性不能显式传 undefined）',
    code: 'interface Opt {\n  a?: number;\n}\nexport function probe(): Opt {\n  return { a: undefined };\n}\n',
    expectCodes: ['TS2375'],
  },
];

function runTsc(project: string) {
  const result = spawnSync(
    process.execPath,
    [
      join(REPO_ROOT, 'node_modules/typescript/bin/tsc'),
      '--pretty',
      'false',
      '--noEmit',
      '-p',
      project,
    ],
    { cwd: REPO_ROOT, encoding: 'utf8' },
  );
  if (result.error) throw result.error;
  return { status: result.status, output: result.stdout + result.stderr };
}

export function runNegative(): boolean {
  // 并行 verify 各用自己的临时项目；探针不会进入源码或被另一个 typecheck 编译。
  const scratch = join(REPO_ROOT, '.tmp');
  mkdirSync(scratch, { recursive: true });
  const dir = mkdtempSync(join(scratch, 'strict-'));
  const project = join(dir, 'tsconfig.json');
  try {
    writeFileSync(
      project,
      JSON.stringify({
        extends: '../../packages/engine/tsconfig.json',
        files: [PROBE_NAME],
        include: [],
      }),
    );
    let allPass = true;
    for (const c of NEGATIVE_CASES) {
      writeFileSync(join(dir, PROBE_NAME), c.code);
      const { status, output } = runTsc(project);
      const diagnostics = output.split('\n').filter((line) => line.includes(`${PROBE_NAME}(`));
      const pass =
        status !== null &&
        status !== 0 &&
        c.expectCodes.every((code) => diagnostics.some((line) => line.includes(`error ${code}:`)));
      if (!pass) allPass = false;
      console.log(
        `${pass ? 'PASS' : 'FAIL'}  ${c.name}（期望 ${c.expectCodes.join(', ')}，tsc ${status}）`,
      );
      process.stdout.write(output);
    }
    return allPass;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv.slice(2).includes('--negative')) {
  console.log('== 严格模式反例验证（探针必须被 tsc 抓到） ==');
  process.exitCode = runNegative() ? 0 : 1;
} else {
  console.log('== 严格模式正向验证（真实代码零错误） ==');
  const { status, output } = runTsc(join(REPO_ROOT, 'tsconfig.json'));
  process.stdout.write(output);
  console.log(status === 0 ? 'PASS  根 tsconfig 无错误' : 'FAIL  根 tsconfig 有错误');
  process.exitCode = status === 0 ? 0 : 1;
}
