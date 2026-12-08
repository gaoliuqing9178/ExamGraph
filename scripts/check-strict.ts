/**
 * INFRA-01 AC2 —— 严格模式生效的反例证明。
 *
 * 做法：往 packages/engine/src 临时写入一段"隐式 any / 严格模式必然报错"的代码，
 * 用仓库自身的 tsconfig 跑 tsc，断言它**必须**报错且错误码符合预期；随后删除探针。
 * 这是"故意写一个隐式 any 能被 pnpm typecheck 抓到"的可复现版本。
 *
 * 用法：
 *   tsx scripts/check-strict.ts            # 正向：真实代码零错误（exit 0）
 *   tsx scripts/check-strict.ts --negative # 反向：植入违规必须被 tsc 抓到（exit 0 表示"抓到了"）
 */
import { execFileSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const TARGET_PKG = 'engine';
const PROBE_FILE = join(REPO_ROOT, 'packages', TARGET_PKG, 'src', '__strict_probe__.ts');

/** 每条都是"关掉 strict 就不会报、开着 strict 必报"的用例 */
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

function runTsc(project: string): { ok: boolean; output: string } {
  try {
    const out = execFileSync(
      process.execPath,
      [join(REPO_ROOT, 'node_modules', 'typescript', 'bin', 'tsc'), '--noEmit', '-p', project],
      { cwd: REPO_ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    );
    return { ok: true, output: out };
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string };
    return { ok: false, output: `${e.stdout ?? ''}${e.stderr ?? ''}` };
  }
}

export function runNegative(): boolean {
  let allPass = true;
  const project = join(REPO_ROOT, 'packages', TARGET_PKG, 'tsconfig.json');

  for (const c of NEGATIVE_CASES) {
    writeFileSync(PROBE_FILE, c.code, 'utf8');
    const { ok, output } = runTsc(project);
    const matched = c.expectCodes.every((code) => output.includes(code));
    const pass = !ok && matched;
    if (!pass) allPass = false;

    console.log(`${pass ? 'PASS' : 'FAIL'}  ${c.name}`);
    console.log(`      期望错误码 ${c.expectCodes.join(', ')}；tsc 退出码 ${ok ? 0 : 2}`);
    const lines = output
      .split('\n')
      .filter((l) => l.includes('__strict_probe__'))
      .slice(0, 2);
    for (const l of lines) console.log(`      ${l.trim()}`);
  }

  rmSync(PROBE_FILE, { force: true });
  return allPass;
}

function main(): void {
  const negative = process.argv.slice(2).includes('--negative');

  if (negative) {
    console.log('== 严格模式反例验证（探针必须被 tsc 抓到） ==');
    const pass = runNegative();
    console.log(`\n探针文件已清理：${PROBE_FILE.replace(REPO_ROOT, '.')}`);
    process.exit(pass ? 0 : 1);
  }

  console.log('== 严格模式正向验证（真实代码零错误） ==');
  const { ok, output } = runTsc(join(REPO_ROOT, 'tsconfig.json'));
  process.stdout.write(output);
  console.log(ok ? 'PASS  根 tsconfig 无错误' : 'FAIL  根 tsconfig 有错误');
  process.exit(ok ? 0 : 1);
}

main();
