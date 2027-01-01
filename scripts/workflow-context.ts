import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import {
  type FeatureItem,
  parseFeatureIds,
  readFeatureManifest,
  REPO_ROOT,
  runCli,
  selectFeatures,
} from './workflow-manifest.js';

const read = (file: string) => readFileSync(join(REPO_ROOT, file), 'utf8');

// 按手册表格首列匹配 API-01/03、GATE 等写法。正文提及的其他 ID 不是归属声明。
function decisionIndex(handoff: string) {
  const lines = handoff.split(/\r?\n/);
  const start = lines.findIndex((line) => line.trim() === '### 仍需负责人裁决');
  const end = lines.findIndex((line, i) => i > start && /^#{1,3} /.test(line));
  const rows = lines.flatMap((line, i) => {
    if (start < 0 || i <= start || (end >= 0 && i >= end)) return [];
    const match = /^\| (D\d+) · ([^|]+)\|/.exec(line);
    if (!match) return [];
    const targets = new Set<string>();
    for (const [, area, numbers] of match[2]!.matchAll(/\b([A-Z]+)(?:-(\d+(?:\/\d+)*))?\b/g)) {
      if (numbers) numbers.split('/').forEach((n) => targets.add(`${area}-${n}`));
      else if (area) targets.add(area);
    }
    return [{ id: match[1]!, line: i + 1, targets }];
  });
  return (feature: FeatureItem) => {
    const explicit = new Set(JSON.stringify(feature).match(/\bD\d+\b/g));
    return rows
      .filter(
        (r) =>
          r.targets.has(feature.id) ||
          r.targets.has(feature.id.split('-')[0]!) ||
          explicit.has(r.id),
      )
      .map((r) => `${r.id}:L${r.line}`)
      .join(' ');
  };
}

export function overview(features: readonly FeatureItem[]): string {
  const done = new Set(features.filter((f) => f.status === 'done').map((f) => f.id));
  const ready = features
    .filter((f) => f.status === 'todo' && f.dependsOn.every((id) => done.has(id)))
    .sort((a, b) => Number(a.day.slice(1)) - Number(b.day.slice(1)));
  const active = features.filter((f) => !['todo', 'done'].includes(f.status));
  const decisions = decisionIndex(read('docs/handoff.md'));
  return [
    `feature_list.json · done=${done.size}/${features.length} · 候选 ${ready.length}（仅依赖已完成，非批准）`,
    ...active.map((f) => `${f.status} ${f.id} ${f.statusNote ?? f.summary}`),
    ...ready.map(
      (f) =>
        `${f.day} ${f.id} ${f.priority}/${f.level} ${f.hours}h ← ${f.dependsOn.join(',') || '无'} ${decisions(f)} ${f.summary}`,
    ),
    '先核 docs/handoff.md §一、§十一（D 编号为待核提示）与相关 QA，再报审；人工凭据、授权和环境另核。',
  ].join('\n');
}

/** 仅匹配规格的编号二、三级标题；每个小节保留四级标题及其正文。 */
export function specSections(markdown: string, refs: string[], full: boolean): string {
  const lines = markdown.split(/\r?\n/);
  const headings = lines.flatMap((line, index) => {
    const match = /^#{2,3}\s+(\d+(?:\.\d+)*)\.?\s/.exec(line);
    return match ? [{ ref: `§${match[1]}`, index }] : [];
  });
  return [...new Set(refs)]
    .map((ref) => {
      const matches = headings.filter((h) => h.ref === ref);
      if (matches.length !== 1) throw new Error(`examgraph.md：${ref} 标题缺失或重复，请核对原文`);
      const start = matches[0]!.index;
      const end = headings.find((h) => h.index > start)?.index ?? lines.length;
      return full
        ? lines.slice(start, end).join('\n').trimEnd()
        : `${ref} examgraph.md:${start + 1}-${end}`;
    })
    .join(full ? '\n\n' : '\n');
}

export function buildContext(ids: readonly string[], specOnly = false, handoff?: string): string {
  const manifest = readFeatureManifest();
  const selected = selectFeatures(ids, manifest);
  const spec = specSections(
    read('examgraph.md'),
    selected.flatMap((f) => f.specRefs),
    specOnly,
  );
  if (specOnly) return spec;
  const decisions = decisionIndex(handoff ?? read('docs/handoff.md'));
  const status = new Map(manifest.features.map((f) => [f.id, f.status]));
  const focus = new Set(selected.flatMap((f) => [f.id, ...f.dependsOn]));
  const history = new Map<string, number[]>();
  read('qa_reports/INDEX.md')
    .split(/\r?\n/)
    .forEach((line, i) => {
      const id = line.split('|')[1]?.trim();
      if (id && focus.has(id)) history.set(id, [...(history.get(id) ?? []), i + 1]);
    });
  return [
    'feature_list.json · 选中项（非批准）｜待核提示见 docs/handoff.md §十一，已裁决部分以原文为准。',
    ...selected.flatMap((f) => [
      `## ${f.id} · ${f.day} ${f.hours}h · ${f.status} · ${f.priority}/${f.level} · ${f.track} · ${f.owner}`,
      f.summary,
      `依赖：${f.dependsOn.map((id) => `${id}:${status.get(id)}`).join(', ') || '无'}；specRefs：${f.specRefs.join(' ')}；待核：${decisions(f) || '另查手册'}`,
      ...[
        f.statusNote && `状态说明：${f.statusNote}`,
        f.risks && `风险：${f.risks}`,
        f.fallback && `降级：${f.fallback}`,
      ].filter(Boolean),
      ...f.tasks.map((t) => `- ${t}`),
      ...f.acceptance.map(
        (a) => `${a.id}: ${a.criterion}\n  check: ${a.check}\n  evidence: ${a.evidence}`,
      ),
      `产物：${f.artifacts.join(', ')}`,
    ]),
    spec,
    `qa_reports/INDEX.md：${[...history].map(([id, rows]) => `${id}:L${rows.join(',')}`).join(' ') || '未匹配'}`,
    '核对依赖契约及相关裁决；开发与独立 QA 各跑 pnpm verify，逐 AC 单独取证。',
  ].join('\n');
}

function main(): void {
  const { values } = parseArgs({
    options: {
      features: { type: 'string' },
      spec: { type: 'boolean' },
      save: { type: 'boolean' },
    },
  });
  const text =
    values.features === undefined && !values.spec
      ? overview(readFeatureManifest().features)
      : buildContext(parseFeatureIds(values.features), values.spec);
  if (!values.save) return console.log(text);
  const dir = join(REPO_ROOT, '.tmp', 'workflow');
  mkdirSync(dir, { recursive: true });
  const file = join(mkdtempSync(join(dir, 'context-')), 'context.md');
  writeFileSync(file, `${text}\n`, 'utf8');
  console.log(file);
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) runCli(main);
