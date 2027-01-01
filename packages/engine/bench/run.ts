/** Root bench command. Timed algorithms live in eval, filesystem operations stay in this host. */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import {
  checkEngineBenchmark,
  runEngineBenchmark,
  type EngineBenchReport,
} from '../../eval/src/bench-engine.js';

const args = process.argv.slice(2);
const checkIndex = args.indexOf('--check');
try {
  let report: EngineBenchReport;
  if (checkIndex !== -1) {
    const path = args[checkIndex + 1];
    if (path === undefined || path.startsWith('--'))
      throw new Error('--check requires a report path');
    report = JSON.parse(await readFile(path, 'utf8')) as EngineBenchReport;
  } else {
    report = runEngineBenchmark();
    if (!args.includes('--no-write')) {
      const directory = new URL('../../../data/reports/', import.meta.url);
      await mkdir(directory, { recursive: true });
      const path = new URL('engine-bench.json', directory);
      await writeFile(path, `${JSON.stringify(report, null, 2)}\n`);
      console.log(`Report saved to ${fileURLToPath(path)}`);
    }
  }
  for (const row of report.cases) {
    console.log(
      `${row.size}/${row.budgetRatio}/${row.density} samples=${row.schedule.count}/${row.judgment.count} tasks=${row.taskCount} judgments=${row.judgmentCount} schedule p95=${row.schedule.p95.toFixed(3)} ms judgment p95=${row.judgment.p95.toFixed(3)} ms`,
    );
  }
  const failures = checkEngineBenchmark(report);
  if (failures.length > 0) {
    for (const failure of failures) console.error(failure);
    process.exitCode = 1;
  } else
    console.log('[bench:engine] PASS: 27 conditions, 100 samples each, 120-node p95 < 100/200 ms');
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
