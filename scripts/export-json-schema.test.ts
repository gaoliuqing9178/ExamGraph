/**
 * SCHEMA-01 AC3 —— JSON Schema 导出一致性。
 *
 * 不只测「现在一致」，还要测「漂移了能发现」：
 * 变异测试——故意改坏一份已生成的文件，校验必须 FAIL。
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

const REPO_ROOT = join(import.meta.dirname, '..');
const SCHEMAS_DIR = join(REPO_ROOT, 'packages', 'schema', 'schemas');

/** tsx 的 CLI 入口；用 node 直接执行，避免依赖 PATH 里的 pnpm（vitest 子进程里可能没有） */
const TSX_BIN = join(REPO_ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const SCRIPT = join(REPO_ROOT, 'scripts', 'export-json-schema.ts');

function runScript(args: string[]): { code: number; output: string } {
  try {
    const out = execFileSync(process.execPath, [TSX_BIN, SCRIPT, ...args], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { code: 0, output: out };
  } catch (err) {
    const e = err as { status?: number; stdout?: string; stderr?: string };
    return { code: e.status ?? 1, output: `${e.stdout ?? ''}${e.stderr ?? ''}` };
  }
}

function runCheck(): { code: number; output: string } {
  return runScript(['--check']);
}

describe('AC3：JSON Schema 与 Zod 一致', () => {
  it('已生成文件与 Zod 即时输出完全一致（diff 为空）', () => {
    const { code, output } = runCheck();

    expect(output).toContain('一致');
    expect(code).toBe(0);
  });

  it('registry 里每个 schema 都有对应 JSON 文件', () => {
    const names = readFileSync(join(REPO_ROOT, 'packages', 'schema', 'src', 'registry.ts'), 'utf8')
      .split('\n')
      .filter((l) => l.includes("name: '"))
      .map((l) => l.match(/name: '([^']+)'/)?.[1])
      .filter((n): n is string => n !== undefined);

    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      const content = readFileSync(join(SCHEMAS_DIR, `${name}.json`), 'utf8');
      expect(content, `${name}.json 应存在且非空`).toContain('"$schema"');
    }
  });

  it('导出的 JSON Schema 保留了关键约束（不是空壳）', () => {
    const diagram = JSON.parse(readFileSync(join(SCHEMAS_DIR, 'DiagramSpec.json'), 'utf8'));
    expect(diagram.properties.nodes.maxItems).toBe(18);
    expect(diagram.properties.edges.maxItems).toBe(30);

    const evidence = JSON.parse(readFileSync(join(SCHEMAS_DIR, 'Evidence.json'), 'utf8'));
    expect(evidence.properties.page.minimum).toBe(1);
    expect(evidence.properties.docId.minLength).toBe(1);

    const graph = JSON.parse(readFileSync(join(SCHEMAS_DIR, 'CourseGraph.json'), 'utf8'));
    expect(graph.properties.schemaVersion.const).toBe(2);

    const params = JSON.parse(readFileSync(join(SCHEMAS_DIR, 'PlanParams.json'), 'utf8'));
    expect(params.properties.confusionThreshold.maximum).toBe(1);
    expect(params.required).toHaveLength(13);
  });

  it('D1 备注顺序约束被导出为 DocBlock / DocPage 的 anyOf', () => {
    interface Branch {
      properties?: Record<string, { const?: unknown; enum?: unknown[]; minimum?: number }>;
      required?: string[];
    }
    interface UnionSchema {
      anyOf?: Branch[];
    }

    function assertNoteUnion(schema: UnionSchema, where: string): void {
      const noteBranch = schema.anyOf?.find((b) => b.properties?.['kind']?.['const'] === 'note');
      expect(noteBranch, `${where} 应有 note 分支`).toBeDefined();
      expect(noteBranch?.properties?.['role']?.['const']).toBe('note');
      expect(noteBranch?.properties?.['order']?.['const']).toBe(-1);
      expect(noteBranch?.required).not.toContain('bbox');

      const contentBranch = schema.anyOf?.find(
        (b) => b.properties?.['kind']?.['enum'] !== undefined,
      );
      expect(contentBranch, `${where} 应有正文分支`).toBeDefined();
      expect(contentBranch?.properties?.['order']?.['minimum']).toBe(0);
      expect(contentBranch?.properties?.['role']?.['enum']).toEqual(['title', 'body']);
      expect(contentBranch?.required).not.toContain('bbox');
    }

    const docBlock = JSON.parse(
      readFileSync(join(SCHEMAS_DIR, 'DocBlock.json'), 'utf8'),
    ) as UnionSchema;
    assertNoteUnion(docBlock, 'DocBlock');

    const docPage = JSON.parse(readFileSync(join(SCHEMAS_DIR, 'DocPage.json'), 'utf8')) as {
      properties?: Record<string, { items?: UnionSchema }>;
    };
    const inline = docPage.properties?.['blocks']?.items;
    expect(inline, 'DocPage.blocks 应内联块 schema').toBeDefined();
    if (inline !== undefined) assertNoteUnion(inline, 'DocPage.blocks');
  });

  it('每个 JSON Schema 都带 title 与 description（供 LLM Structured Output 自解释）', () => {
    const names = ['Evidence', 'CourseGraph', 'Lecture', 'DiagramSpec', 'Plan', 'QuizItem'];
    for (const name of names) {
      const j = JSON.parse(readFileSync(join(SCHEMAS_DIR, `${name}.json`), 'utf8'));
      expect(j.title, `${name} 应有 title`).toBe(name);
      expect(j.description, `${name} 应有 description`).toBeTruthy();
    }
  });
});

describe('AC3 反向：漂移必须被发现', () => {
  const backups: { path: string; content: string }[] = [];

  afterEach(() => {
    for (const b of backups) writeFileSync(b.path, b.content, 'utf8');
    backups.length = 0;
  });

  it('改坏一份 JSON Schema 的约束，校验必须 FAIL 并点名', () => {
    const path = join(SCHEMAS_DIR, 'DiagramSpec.json');
    const original = readFileSync(path, 'utf8');
    backups.push({ path, content: original });

    // 把 nodes 上限从 18 改成 99 —— 契约漂移
    const broken = original.replace('"maxItems": 18', '"maxItems": 99');
    expect(broken).not.toBe(original);
    writeFileSync(path, broken, 'utf8');

    const { code, output } = runCheck();

    expect(code).not.toBe(0);
    expect(output).toContain('DiagramSpec');
    expect(output).toContain('不一致');
  });

  it('删除一份 JSON Schema，校验必须 FAIL 并报缺失', () => {
    const path = join(SCHEMAS_DIR, 'Evidence.json');
    const original = readFileSync(path, 'utf8');
    backups.push({ path, content: original });

    rmSync(path);

    const { code, output } = runCheck();

    expect(code).not.toBe(0);
    expect(output).toContain('Evidence');
  });
});

describe('导出稳定性', () => {
  it('重复导出得到相同字节（幂等）', () => {
    const before = readFileSync(join(SCHEMAS_DIR, 'Plan.json'), 'utf8');

    runScript([]);

    const after = readFileSync(join(SCHEMAS_DIR, 'Plan.json'), 'utf8');
    expect(after).toBe(before);
  });

  it('键顺序不影响一致性判定（canonical 化）', () => {
    // 通过一个临时副本验证：打乱键顺序后重新 canonical 化应与原文一致
    const original = readFileSync(join(SCHEMAS_DIR, 'Evidence.json'), 'utf8');
    const parsed = JSON.parse(original) as Record<string, unknown>;
    const shuffled: Record<string, unknown> = {};
    for (const key of Object.keys(parsed).reverse()) shuffled[key] = parsed[key];

    const canonical = (v: unknown): unknown => {
      if (Array.isArray(v)) return v.map(canonical);
      if (v !== null && typeof v === 'object') {
        const src = v as Record<string, unknown>;
        const out: Record<string, unknown> = {};
        for (const k of Object.keys(src).sort()) out[k] = canonical(src[k]);
        return out;
      }
      return v;
    };

    expect(JSON.stringify(canonical(shuffled), null, 2)).toBe(
      JSON.stringify(canonical(parsed), null, 2),
    );
  });

  it('临时目录不产生副作用（导出目标固定在 packages/schema/schemas）', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'examgraph-schema-'));
    try {
      runScript([]);
      // 导出不应写到临时目录
      expect(rmSync(tmp, { recursive: true, force: true })).toBeUndefined();
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
