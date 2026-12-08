/**
 * INFRA-01 AC3 —— 包边界约束的机器检查（ADR-3）。
 *
 * packages/{schema,engine,docparse} 只允许 Web 标准 API 与注入的 Storage 接口，
 * 禁止直接依赖 Node 内置模块。违反即以非 0 退出码结束，供 CI 阻断。
 *
 * 用法：
 *   tsx scripts/check-boundaries.ts            # 扫描仓库真实源码
 *   tsx scripts/check-boundaries.ts --self-test # 用内置夹具验证脚本自身能抓到违规
 *   tsx scripts/check-boundaries.ts --inject schema # 临时在 packages/schema 植入违规源码，验证能扫出，随后删除
 */
import { readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const GUARDED_PACKAGES = ['schema', 'engine', 'docparse'] as const;
export type GuardedPackage = (typeof GUARDED_PACKAGES)[number];

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

/** 命中即违规的 import 形式 */
const IMPORT_PATTERNS: readonly { name: string; re: RegExp }[] = [
  {
    name: 'static import/export',
    re: /\b(?:import|export)\b[^'"\n]*?from\s*['"]node:([a-z_/]+)['"]/g,
  },
  { name: 'side-effect import', re: /\bimport\s*['"]node:([a-z_/]+)['"]/g },
  { name: 'dynamic import', re: /\bimport\s*\(\s*['"]node:([a-z_/]+)['"]\s*\)/g },
  { name: 'require', re: /\brequire\s*\(\s*['"]node:([a-z_/]+)['"]\s*\)/g },
  {
    name: 'bare builtin import',
    re: /\b(?:import|export)\b[^'"\n]*?from\s*['"](fs|path|url|crypto|buffer|stream|os|child_process|zlib|util|events|worker_threads)['"]/g,
  },
];

export interface Violation {
  file: string;
  line: number;
  rule: string;
  module: string;
  text: string;
}

export function scanSource(source: string, file: string): Violation[] {
  const violations: Violation[] = [];
  const lines = source.split('\n');

  for (const { name, re } of IMPORT_PATTERNS) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(source)) !== null) {
      const line = source.slice(0, m.index).split('\n').length;
      violations.push({
        file,
        line,
        rule: name,
        module: m[1] ?? '?',
        text: (lines[line - 1] ?? '').trim(),
      });
    }
  }
  return violations.sort((a, b) => a.line - b.line || a.rule.localeCompare(b.rule));
}

function toPosix(p: string): string {
  return p.split('\\').join('/');
}

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'dist' || entry.startsWith('.')) continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx|mts|cts|js|mjs|cjs)$/.test(entry)) out.push(full);
  }
  return out;
}

export interface ScanResult {
  packages: { pkg: GuardedPackage; files: number; violations: Violation[] }[];
  totalFiles: number;
  totalViolations: number;
}

export function scanRepo(root: string = REPO_ROOT): ScanResult {
  const packages = GUARDED_PACKAGES.map((pkg) => {
    const srcDir = join(root, 'packages', pkg, 'src');
    const files = walk(srcDir);
    const violations = files.flatMap((f) =>
      scanSource(readFileSync(f, 'utf8'), toPosix(relative(root, f))),
    );
    return { pkg, files: files.length, violations };
  });

  return {
    packages,
    totalFiles: packages.reduce((n, p) => n + p.files, 0),
    totalViolations: packages.reduce((n, p) => n + p.violations.length, 0),
  };
}

/** 脚本自检夹具：这些必须被判定为违规 */
export const SELF_TEST_SOURCES: readonly {
  file: string;
  source: string;
  expectModules: string[];
}[] = [
  { file: 'static.ts', source: "import { readFileSync } from 'node:fs';\n", expectModules: ['fs'] },
  { file: 'side-effect.ts', source: "import 'node:crypto';\n", expectModules: ['crypto'] },
  { file: 'dynamic.ts', source: "const m = await import('node:path');\n", expectModules: ['path'] },
  { file: 'require.ts', source: "const z = require('node:zlib');\n", expectModules: ['zlib'] },
  { file: 'bare.ts', source: "import { join } from 'path';\n", expectModules: ['path'] },
  { file: 'export-from.ts', source: "export { tmpdir } from 'node:os';\n", expectModules: ['os'] },
];

export function runSelfTest(): boolean {
  let ok = true;
  for (const fx of SELF_TEST_SOURCES) {
    const hits = scanSource(fx.source, fx.file);
    const found = new Set(hits.map((h) => h.module));
    const pass = fx.expectModules.every((mod) => found.has(mod));
    if (!pass) ok = false;
    console.log(
      `${pass ? 'PASS' : 'FAIL'}  ${fx.file.padEnd(16)} 命中模块: [${[...found].join(', ')}]`,
    );
  }
  return ok;
}

export const INJECTED_FILE = '__boundary_probe__.ts';
export const INJECTED_SOURCE = [
  "import { readFileSync } from 'node:fs';",
  '',
  "export const probe = readFileSync('x');",
  '',
].join('\n');

/**
 * 验收用的可复现注入：把违规源码临时写进 packages/<pkg>/src，扫描后无条件删除。
 * 用于证明"脚本确实能扫出 packages/schema 里的 node: 引用"，而不是只会报 0。
 */
export function injectAndScan(
  pkg: GuardedPackage,
  root: string = REPO_ROOT,
): { result: ScanResult; probeFile: string } {
  const probeFile = join(root, 'packages', pkg, 'src', INJECTED_FILE);
  writeFileSync(probeFile, INJECTED_SOURCE, 'utf8');
  try {
    return { result: scanRepo(root), probeFile: toPosix(relative(root, probeFile)) };
  } finally {
    rmSync(probeFile, { force: true });
  }
}

function main(): void {
  const argv = process.argv.slice(2);
  const args = new Set(argv);

  if (args.has('--inject')) {
    const pkg = argv[argv.indexOf('--inject') + 1] as GuardedPackage | undefined;
    if (!pkg || !GUARDED_PACKAGES.includes(pkg)) {
      console.error(`--inject 需要指定包名，可选：${GUARDED_PACKAGES.join(' / ')}`);
      process.exit(2);
    }
    const { result, probeFile } = injectAndScan(pkg);
    const hit = result.packages.find((p) => p.pkg === pkg);
    console.log(`== 注入验证：已临时写入 ${probeFile} ==`);
    for (const v of hit?.violations ?? []) {
      console.log(`  ✗ ${v.file}:${v.line}  ${v.rule} → node:${v.module}`);
      console.log(`      ${v.text}`);
    }
    console.log(`
合计 ${result.totalViolations} 处违规（期望 ≥ 1）`);
    console.log(`探针文件已删除：${!statSyncSafe(join(REPO_ROOT, probeFile))}`);
    process.exit(result.totalViolations > 0 ? 0 : 1);
  }

  if (args.has('--self-test')) {
    console.log('== check-boundaries 自检（夹具应全部命中） ==');
    const ok = runSelfTest();
    process.exit(ok ? 0 : 1);
  }

  console.log('== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==');
  const result = scanRepo();

  for (const p of result.packages) {
    console.log(`\n[packages/${p.pkg}] 扫描 ${p.files} 个源文件，命中 ${p.violations.length} 处`);
    for (const v of p.violations) {
      console.log(`  ✗ ${v.file}:${v.line}  ${v.rule} → node:${v.module}`);
      console.log(`      ${v.text}`);
    }
  }

  console.log(
    `\n合计：${result.totalFiles} 个文件，${result.totalViolations} 处违规（允许范围：0）`,
  );
  process.exit(result.totalViolations === 0 ? 0 : 1);
}

function statSyncSafe(path: string): boolean {
  try {
    statSync(path);
    return true;
  } catch {
    return false;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
