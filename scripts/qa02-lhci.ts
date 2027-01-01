/**
 * QA-02 AC2 —— 预置课首屏 Lighthouse CI（LCP < 2.5s）。
 *
 * - 使用生产构建产物 `apps/web/dist`（静态托管）+ 真实 Fastify + Postgres（提供预置课程图谱，
 *   运行期零外部 LLM 调用）。
 * - 调用已固定安装的 `@lhci/cli@0.15.1`（`npx lhci autorun`）对预置课首屏采集 3 次 desktop
 *   Lighthouse 报告，提取中位/全部 LCP 数值写入 `.tmp/workflow/qa02/lhci/summary.json`。
 */
import { spawn } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { CourseGraphSchema } from '../packages/schema/src/index.js';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

import { buildServer } from '../apps/api/src/server.js';
import { MemoryObjectStore } from '../apps/api/src/storage.js';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const DIST_DIR = join(REPO_ROOT, 'apps', 'web', 'dist');
const PRESET_GRAPH_PATH = join(REPO_ROOT, 'data', 'presets', 'tcpip-routing-2026', 'graph.json');
const MIGRATIONS_FOLDER = join(REPO_ROOT, 'packages', 'db', 'drizzle');
const OUT_DIR = join(REPO_ROOT, '.tmp', 'workflow', 'qa02', 'lhci');
const API_PORT = 3349;
const WEB_PORT = 4449;
const DB_URL =
  process.env['EXAMGRAPH_TEST_DATABASE_URL'] ??
  'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.mjs': 'text/javascript; charset=utf-8',
};

function startStaticServer() {
  return createServer((req, res) => {
    const reqUrl = new URL(req.url ?? '/', `http://127.0.0.1:${WEB_PORT}`);
    if (reqUrl.pathname.startsWith('/api/')) {
      res.writeHead(307, { location: `http://127.0.0.1:${API_PORT}${reqUrl.pathname}${reqUrl.search}` });
      res.end();
      return;
    }
    const candidate = join(DIST_DIR, reqUrl.pathname === '/' ? 'index.html' : reqUrl.pathname);
    const filePath =
      existsSync(candidate) && statSync(candidate).isFile() ? candidate : join(DIST_DIR, 'index.html');
    res.writeHead(200, { 'content-type': MIME[extname(filePath)] ?? 'application/octet-stream' });
    createReadStream(filePath).pipe(res);
  });
}

async function runLhci(url: string): Promise<number> {
  return new Promise((res, rej) => {
    const lhciBin = join(REPO_ROOT, 'node_modules', '.bin', process.platform === 'win32' ? 'lhci.cmd' : 'lhci');
    const args = [
      'autorun',
      `--config=${join(REPO_ROOT, 'lighthouserc.json')}`,
      `--collect.url=${url}`,
      `--collect.settings.chromeFlags=--no-sandbox --headless=new --disable-gpu`,
    ];
    const child = spawn(lhciBin, args, {
      cwd: REPO_ROOT,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
    child.on('error', rej);
    child.on('exit', (code) => res(code ?? 1));
  });
}

async function main() {
  if (!existsSync(join(DIST_DIR, 'index.html'))) {
    throw new Error('缺少 apps/web/dist/index.html，请先运行 pnpm --filter @examgraph/web build');
  }
  mkdirSync(OUT_DIR, { recursive: true });

  const db = drizzle(DB_URL);
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  await db.$client.end();

  const pool = new Pool({ connectionString: DB_URL });
  const app = buildServer({
    pool,
    objectStore: new MemoryObjectStore(),
    autoPurgeOnDelete: false,
    deletionSweepIntervalMs: 0,
    logger: false,
  });
  await app.listen({ port: API_PORT, host: '127.0.0.1' });

  const staticSrv = startStaticServer();
  await new Promise<void>((r) => staticSrv.listen(WEB_PORT, '127.0.0.1', () => r()));

  const userId = `u_lhci_${Date.now()}`;
  try {
    const presetGraph = CourseGraphSchema.parse(JSON.parse(readFileSync(PRESET_GRAPH_PATH, 'utf8')));
    await pool.query('insert into public.users(id, email) values($1, $2)', [userId, `${userId}@lhci.local`]);
    const cRes = await app.inject({
      method: 'POST',
      url: '/api/v1/courses',
      headers: { authorization: `Bearer ${userId}` },
      payload: { name: presetGraph.name, licenseAck: true },
    });
    const { courseId } = cRes.json<{ courseId: string }>();
    const g = { ...presetGraph, courseId };
    await pool.query('insert into api.course_graphs(course_id, graph) values($1, $2::jsonb)', [
      courseId,
      JSON.stringify(g),
    ]);
    await pool.query("update public.courses set status = 'ready' where id = $1", [courseId]);

    const targetUrl = `http://127.0.0.1:${WEB_PORT}/`;
    console.log(`Running Lighthouse CI against ${targetUrl} (preset=${presetGraph.courseId})...`);
    const exitCode = await runLhci(targetUrl);

    const manifestPath = join(OUT_DIR, 'manifest.json');
    const manifestEntries = existsSync(manifestPath)
      ? (JSON.parse(readFileSync(manifestPath, 'utf8')) as Array<{ jsonPath: string; isRepresentativeRun: boolean }>)
      : [];
    const lhrPaths =
      manifestEntries.length > 0
        ? manifestEntries.map((m) => m.jsonPath)
        : readdirSync(OUT_DIR)
            .filter((f) => (f.startsWith('lhr-') || f.endsWith('.report.json')) && f.endsWith('.json'))
            .map((f) => join(OUT_DIR, f));
    const runs = lhrPaths.map((fullPath) => {
      const lhr = JSON.parse(readFileSync(fullPath, 'utf8')) as {
        audits?: { 'largest-contentful-paint'?: { numericValue?: number } };
        categories?: { performance?: { score?: number }; accessibility?: { score?: number } };
      };
      return {
        file: fullPath.split(/[\\/]/).at(-1) ?? fullPath,
        lcpMs: Math.round(lhr.audits?.['largest-contentful-paint']?.numericValue ?? -1),
        performanceScore: lhr.categories?.performance?.score ?? null,
        accessibilityScore: lhr.categories?.accessibility?.score ?? null,
      };
    });
    const lcps = runs.map((r) => r.lcpMs).filter((n) => n >= 0).sort((a, b) => a - b);
    const medianLcpMs = lcps.length > 0 ? lcps[Math.floor(lcps.length / 2)]! : null;
    const summary = {
      url: targetUrl,
      lhciExitCode: exitCode,
      medianLcpMs,
      passedUnder2500ms: medianLcpMs !== null && medianLcpMs < 2500,
      runs,
    };
    writeFileSync(join(OUT_DIR, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
    console.log('LHCI SUMMARY:', JSON.stringify(summary, null, 2));
    if (exitCode !== 0 || !summary.passedUnder2500ms) process.exitCode = 1;
  } finally {
    await pool.query('delete from public.users where id = $1', [userId]).catch(() => {});
    staticSrv.close();
    await app.close();
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
