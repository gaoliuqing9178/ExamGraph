/**
 * TRACK-02 Cohen's κ 计算与仲裁清单。
 *
 * 用法：pnpm track02:kappa [--round2|--round3]
 *
 * 读取：
 * - 第 1 轮：data/presets/tcpip-routing-2026/annotation/track02-annotator-b.csv + .tmp/track02/annotator-a.json
 * - 第 2 轮：.../track02-round2-annotator-b.csv + .tmp/track02/annotator-a-round2.json
 * - 第 3 轮：.../track02-round3-annotator-b.csv + data/fixtures/annotation/track02-round3-annotator-a.json
 *
 * 输出：data/fixtures/annotation/track02[-round<N>]-kappa.json，并把 B/A 原始文件归档到同目录。
 * 若同轮次的 <track02-round<N>-arbitration.json> 存在，则原样并入归档，保证命令可幂等重建交付态。
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

import { cohenKappa } from '../packages/eval/src/kappa.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const ROUND = process.argv.includes('--round3')
  ? 3
  : process.argv.includes('--round2')
    ? 2
    : 1;
const SUFFIX = ROUND === 1 ? '' : `-round${ROUND}`;
const B_CSV = path.join(
  ROOT,
  `data/presets/tcpip-routing-2026/annotation/track02${SUFFIX}-annotator-b.csv`,
);
// A 的原始标签统一从 data/fixtures/annotation 归档读取，避免依赖未入库的 .tmp
const A_JSON = path.join(
  ROOT,
  'data/fixtures/annotation',
  ROUND === 1 ? 'track02-annotator-a.json' : `track02-round${ROUND}-annotator-a.json`,
);
const OUT_DIR = path.join(ROOT, 'data/fixtures/annotation');
const OUT_JSON = path.join(OUT_DIR, `track02${SUFFIX}-kappa.json`);
// 仲裁记录独立成档，计算 κ 时原样并入归档，保证命令可幂等重建交付态
const ARBITRATION_JSON = path.join(OUT_DIR, `track02${SUFFIX}-arbitration.json`);

const ALLOWED = new Set(
  ROUND === 1 ? ['hard', 'soft', 'related', 'none'] : ['prerequisite', 'not_prerequisite'],
);
const DESIGN =
  ROUND === 1
    ? 'ordinal hard/soft/related/none'
    : ROUND === 2
      ? 'binary prerequisite / not_prerequisite'
      : 'binary prerequisite / not_prerequisite on pairs unseen in earlier rounds';

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]!;
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (char !== '\r') {
      field += char;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((candidate) => candidate.some((cell) => cell.trim() !== ''));
}

function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}

interface ALabel {
  pairId: string;
  label: string;
  note: string;
}

interface BRow {
  pairId: string;
  targetTitle: string;
  prereqTitle: string;
  label: string;
  comment: string;
}

if (!fs.existsSync(B_CSV)) {
  console.error(`缺少 B 标注文件：${B_CSV}`);
  process.exit(1);
}
if (!fs.existsSync(A_JSON)) {
  console.error(`缺少 A 标签文件：${A_JSON}`);
  process.exit(1);
}

const table = parseCsv(fs.readFileSync(B_CSV, 'utf8'));
const header = table[0] ?? [];
const index = new Map(header.map((name, position) => [name, position]));
for (const required of ['pairId', 'targetTitle', 'prereqTitle', 'label', 'comment']) {
  if (!index.has(required)) {
    console.error(`B CSV 缺少列：${required}`);
    process.exit(1);
  }
}

const bRows: BRow[] = table.slice(1).map((cells) => ({
  pairId: cells[index.get('pairId')!] ?? '',
  targetTitle: cells[index.get('targetTitle')!] ?? '',
  prereqTitle: cells[index.get('prereqTitle')!] ?? '',
  label: (cells[index.get('label')!] ?? '').trim(),
  comment: cells[index.get('comment')!] ?? '',
}));

const missing = bRows.filter((row) => row.label === '');
if (missing.length > 0) {
  console.error(
    `B 标注仍有 ${missing.length} 对未填 label：${missing.map((row) => row.pairId).join(', ')}`,
  );
  process.exit(1);
}
for (const row of bRows) {
  if (!ALLOWED.has(row.label)) {
    console.error(`B 标注 ${row.pairId} 的 label 非法：${row.label}`);
    process.exit(1);
  }
}

const aLabels = readJson<ALabel[]>(A_JSON);
const aById = new Map(aLabels.map((item) => [item.pairId, item]));
const bById = new Map(bRows.map((item) => [item.pairId, item]));

const pairIds = [...new Set([...aById.keys(), ...bById.keys()])].sort();
const pairs = pairIds.map((pairId) => {
  const a = aById.get(pairId);
  const b = bById.get(pairId);
  if (a === undefined || b === undefined) {
    console.error(`pairId ${pairId} 只在 A 或只在 B 中出现`);
    process.exit(1);
  }
  return { ...b, aLabel: a.label, aNote: a.note };
});

const kappa = cohenKappa(pairs.map((pair) => ({ a: pair.aLabel, b: pair.label })));
const disagreements = pairs.filter((pair) => pair.aLabel !== pair.label);

// 第 3 轮：若仲裁档案声明了标注者曾提前看到的 pair，则另算一份"排除受限对"的独立 κ
const arbitration =
  ROUND > 1 && fs.existsSync(ARBITRATION_JSON)
    ? readJson<{ exposedPairIds?: string[] }>(ARBITRATION_JSON)
    : undefined;
const exposedPairIds = arbitration?.exposedPairIds ?? [];
const cleanPairs = pairs.filter((pair) => !exposedPairIds.includes(pair.pairId));
const cleanKappa = cohenKappa(cleanPairs.map((pair) => ({ a: pair.aLabel, b: pair.label })));
const pass = kappa.kappa >= 0.7 && (exposedPairIds.length === 0 || cleanKappa.kappa >= 0.7);

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.copyFileSync(B_CSV, path.join(OUT_DIR, `track02${SUFFIX}-annotator-b.csv`));
const aArchive = path.join(OUT_DIR, `track02${SUFFIX}-annotator-a.json`);
if (path.resolve(A_JSON) !== path.resolve(aArchive)) {
  fs.copyFileSync(A_JSON, aArchive);
}

const result = {
  courseId: 'tcpip-routing-2026',
  round: ROUND,
  design: DESIGN,
  computedAt: '2026-12-14',
  threshold: 0.7,
  pass,
  summary: {
    n: kappa.n,
    observedAgreement: kappa.observedAgreement,
    expectedAgreement: kappa.expectedAgreement,
    kappa: kappa.kappa,
    disagreements: disagreements.length,
  },
  matrix: kappa.matrix,
  disagreements: disagreements.map((pair) => ({
    pairId: pair.pairId,
    targetTitle: pair.targetTitle,
    prereqTitle: pair.prereqTitle,
    a: pair.aLabel,
    b: pair.label,
    bComment: pair.comment,
    aNote: pair.aNote,
  })),
  ...(exposedPairIds.length > 0
    ? {
        independence: {
          exposedPairIds,
          clean: {
            n: cleanKappa.n,
            observedAgreement: cleanKappa.observedAgreement,
            expectedAgreement: cleanKappa.expectedAgreement,
            kappa: cleanKappa.kappa,
          },
        },
      }
    : {}),
  ...(arbitration !== undefined ? { arbitration } : {}),
  pairs,
};
fs.writeFileSync(OUT_JSON, `${JSON.stringify(result, null, 2)}\n`);

console.log(
  JSON.stringify(
    {
      pairs: kappa.n,
      observedAgreement: kappa.observedAgreement,
      expectedAgreement: kappa.expectedAgreement,
      kappa: kappa.kappa,
      pass: result.pass,
      disagreements: disagreements.length,
      output: path.relative(ROOT, OUT_JSON),
    },
    null,
    2,
  ),
);
if (!result.pass) process.exit(1);
