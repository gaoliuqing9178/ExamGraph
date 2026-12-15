/**
 * 预置课程校验与 F1 CLI。
 *
 * 用法：
 *   pnpm eval:validate-preset --graph data/presets/<course>/graph.json --quiz data/presets/<course>/quiz.json
 *   pnpm eval:f1 --gold data/presets/<course>/graph.json --predicted <predicted-graph.json>
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

import type { CourseGraph } from '@examgraph/schema';

import { scoreGraph, validatePreset } from './preset.js';

function readJson(file: string): unknown {
  return JSON.parse(fs.readFileSync(path.resolve(file), 'utf8')) as unknown;
}

function argValue(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  return index === -1 ? undefined : args[index + 1];
}

function usage(): never {
  console.error(
    [
      '用法：',
      '  eval:validate-preset --graph <graph.json> --quiz <quiz.json>',
      '  eval:f1 --gold <gold.json> --predicted <predicted.json> [--type hard|soft|allEdges]',
    ].join('\n'),
  );
  process.exit(2);
}

const [command, ...args] = process.argv.slice(2);

if (command === 'validate-preset') {
  const graphPath = argValue(args, '--graph');
  const quizPath = argValue(args, '--quiz');
  if (graphPath === undefined || quizPath === undefined) usage();

  const result = validatePreset({ graph: readJson(graphPath), quiz: readJson(quizPath) });
  process.stdout.write(
    `${JSON.stringify(
      {
        ok: result.ok,
        stats: result.stats,
        errors: result.errors,
        warnings: result.warnings,
      },
      null,
      2,
    )}\n`,
  );
  process.exit(result.ok ? 0 : 1);
}

if (command === 'f1') {
  const goldPath = argValue(args, '--gold');
  const predictedPath = argValue(args, '--predicted');
  if (goldPath === undefined || predictedPath === undefined) usage();

  const gold = readJson(goldPath) as CourseGraph;
  const predicted = readJson(predictedPath) as CourseGraph;
  const typeFlag = args.includes('--type');
  const type = argValue(args, '--type');
  if (typeFlag && type !== 'hard' && type !== 'soft' && type !== 'allEdges') {
    console.error('--type 只支持 hard、soft 或 allEdges');
    process.exit(2);
  }
  const score = scoreGraph(predicted, gold);
  if (type === 'hard' || type === 'soft' || type === 'allEdges') {
    process.stdout.write(`${JSON.stringify({ type, ...score[type] }, null, 2)}\n`);
  } else {
    process.stdout.write(`${JSON.stringify(score, null, 2)}\n`);
  }
  process.exit(0);
}

usage();
