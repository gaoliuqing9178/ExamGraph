/**
 * TRACK-01 AC4 / AC5 —— 计算两人独立标注的 Cohen's κ。
 *
 * 输入：
 * - data/fixtures/annotation/track01-annotator-a.json（开发 Agent 的独立标注）
 * - data/fixtures/annotation/track01-annotator-b.json（负责人的独立标注）
 *
 * 硬约束（docs/annotation-guide.md §6）：
 * - 两人标注的 20 行必须一一对应（id / 目标节点 / 前置节点全等），否则直接失败
 *   ——防止"改标注凑 κ"或"两份表不同源"被悄悄放过去
 * - κ 必须用仲裁前的标签计算；κ < 0.70 时退出码非 0
 *
 * 用法：pnpm track01:kappa
 */
import { readFileSync } from 'node:fs';

type Label = 'hard' | 'soft' | 'related';

interface Row {
  id: number;
  target: string;
  prerequisite: string;
  label: Label;
  reason?: string;
}

interface AnnotationFile {
  annotator: string;
  labels: Row[];
}

const LABELS: readonly Label[] = ['hard', 'soft', 'related'];
const THRESHOLD = 0.7;
const EXPECTED_ROWS = 20;

function read(file: string): AnnotationFile {
  const url = new URL(`../data/fixtures/annotation/${file}`, import.meta.url);
  return JSON.parse(readFileSync(url, 'utf8')) as AnnotationFile;
}

const a = read('track01-annotator-a.json');
const b = read('track01-annotator-b.json');

let ok = true;
const fail = (msg: string): void => {
  ok = false;
  console.log(`  FAIL  ${msg}`);
};

console.log("== TRACK-01 AC4 / AC5 · Cohen's κ ==\n");
console.log(`标注者 A：${a.annotator}（${a.labels.length} 行）`);
console.log(`标注者 B：${b.annotator}（${b.labels.length} 行）\n`);

console.log('--- 1. 两份标注是否同源 ---');
if (a.labels.length !== EXPECTED_ROWS)
  fail(`标注者 A 应有 ${EXPECTED_ROWS} 行，实际 ${a.labels.length}`);
if (b.labels.length !== EXPECTED_ROWS)
  fail(`标注者 B 应有 ${EXPECTED_ROWS} 行，实际 ${b.labels.length}`);

for (const [i, rowA] of a.labels.entries()) {
  const rowB = b.labels[i];
  if (!rowB) {
    fail(`第 ${rowA.id} 行在标注者 B 中缺失`);
    continue;
  }
  if (rowA.id !== rowB.id) fail(`行序不一致：A#${rowA.id} vs B#${rowB.id}`);
  if (rowA.target !== rowB.target)
    fail(`#${rowA.id} 目标节点不一致：${rowA.target} vs ${rowB.target}`);
  if (rowA.prerequisite !== rowB.prerequisite) {
    fail(`#${rowA.id} 前置节点不一致：${rowA.prerequisite} vs ${rowB.prerequisite}`);
  }
  if (!LABELS.includes(rowA.label)) fail(`#${rowA.id} 标注者 A 的标签非法：${rowA.label}`);
  if (!LABELS.includes(rowB.label)) fail(`#${rowA.id} 标注者 B 的标签非法：${rowB.label}`);
}
console.log(ok ? '  PASS  20 行一一对应（id / 目标 / 前置 / 标签合法性）' : '  存在失败项');

console.log('\n--- 2. 逐行对照 ---');
console.log('  #   A        B        一致  目标节点 ← 前置节点');
let agree = 0;
const disagreements: string[] = [];
for (const [i, rowA] of a.labels.entries()) {
  const rowB = b.labels[i]!;
  const same = rowA.label === rowB.label;
  if (same) agree += 1;
  else
    disagreements.push(
      `#${rowA.id} ${rowA.target} ← ${rowA.prerequisite}：A=${rowA.label} / B=${rowB.label}`,
    );
  console.log(
    `  ${String(rowA.id).padStart(2)}  ${rowA.label.padEnd(8)} ${rowB.label.padEnd(8)} ${same ? '✓' : '✗'}     ${rowA.target} ← ${rowA.prerequisite}`,
  );
}

console.log('\n--- 3. κ 计算（仲裁前）---');
const total = a.labels.length;
const p0 = agree / total;
const marginals = LABELS.map((k) => {
  const pa = a.labels.filter((r) => r.label === k).length / total;
  const pb = b.labels.filter((r) => r.label === k).length / total;
  return { k, pa, pb, product: pa * pb };
});
const pe = marginals.reduce((s, m) => s + m.product, 0);
const kappa = pe === 1 ? 1 : (p0 - pe) / (1 - pe);

for (const m of marginals) {
  console.log(
    `  ${m.k.padEnd(8)} pA=${m.pa.toFixed(3)}  pB=${m.pb.toFixed(3)}  乘积=${m.product.toFixed(4)}`,
  );
}
console.log(`  一致数 c = ${agree} / ${total}`);
console.log(`  p₀ = ${p0.toFixed(4)}`);
console.log(`  pₑ = ${pe.toFixed(4)}`);
console.log(
  `  κ  = (${p0.toFixed(4)} − ${pe.toFixed(4)}) / (1 − ${pe.toFixed(4)}) = ${kappa.toFixed(4)}`,
);

console.log('\n--- 4. 阈值判定 ---');
if (kappa >= THRESHOLD) {
  console.log(`  PASS  κ = ${kappa.toFixed(4)} ≥ ${THRESHOLD}`);
} else {
  fail(
    `κ = ${kappa.toFixed(4)} < ${THRESHOLD} —— 按 docs/annotation-guide.md §7 先修订边界描述再重新独立标注`,
  );
}

if (disagreements.length > 0) {
  console.log(`\n分歧 ${disagreements.length} 项（κ 达标后按 §7 逐条仲裁，不参与 κ）：`);
  for (const d of disagreements) console.log(`  - ${d}`);
}

console.log(`\n${ok ? '全部通过' : '存在失败项'}`);
process.exitCode = ok ? 0 : 1;
