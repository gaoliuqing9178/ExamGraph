# 验收报告 · PARSE-05

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | PARSE-05 |
| feature_title | 识别 mc:AlternateContent 中的 m:oMath 公式，抽出线性文本后交 vision tier 还原 LaTeX 并生成口语读法。 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-10 / T2** |
| 报告生成时间 | 2026-12-10 22:10 |
| 代码基线 | worktree `H:/ExamGraph/.worktrees/parse-05-10`，分支 `workspace/PARSE-05-10`，HEAD `a8aea8080d9233d599fa7bcbc65b05e9fb763b15`（dev）+ **未提交工作区变更**（验收开始时 `git status --short` 为 10 项已跟踪改动 + 11 项未跟踪新增，见 §四 步骤 0）。与 PARSE-10 同一份候选基线。 |
| 验收方 | qa-parse-05-10-round1（独立子代理，全新上下文，未参与实现） |
| 判定 | **PASS**（4 条 AC 全部 PASS；§八 记录 2 条非阻塞规格疑问） |

> 权限声明：本轮只读源码、规格、测试与夹具，执行命令；只读探针脚本写在 `%TEMP%`（**未写入仓库**），仓库内仅新增 `qa_reports/PARSE-05-round1.md` 与 `qa_reports/PARSE-10-round1.md`。未修改任何源码、测试断言、夹具、schema、规格或 lockfile，未执行 git commit / push / stash / checkout / reset。
> 说明：验收过程中执行 `pnpm verify` 触发根目录 `scripts/export-json-schema.test.ts`，该测试把 `packages/schema/schemas/*.json` 由 CRLF 改写为 LF（`docs/handoff.md` §三 坑 14 已记录，与本批改动无关）。该副作用由测试自身产生，验收方未编辑也未回滚这些文件，详见 §七。

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 真实样本（离散数学 75 页）独立清点 `m:oMath` 41 个、解析出 41 个 formula 块、文本逐条命中，召回 100.0%（≥80%）；可控 OOXML 5 例验证 Choice 优先、Choice 无可读内容才回退 Fallback 并产出 image 块（§六 AC1）。 |
| AC2 | PASS | 41 条成功转写的 LaTeX 全部被 KaTeX 0.19.1（`throwOnError`）解析，渲染错误 0；4 条非法 LaTeX 负例全部抛错，证明检查非空转（§六 AC2）。 |
| AC3 | PASS | 41 个公式中 20 条成功转写，块上 `speech` 全部非空且不含反斜杠，违规 0；21 条夹带 `\frac` 的对照全部被判失败且不写任何字段；超时对照组 41 条无任何 `speech`/`latex`（§六 AC3）。 |
| AC4 | PASS | 注入永不返回的 vision 替身 + 30 ms 超时后，75 页全部通过 `DocPageSchema`，41 个 formula 块 `text` 与原始 `m:t` 逐条一致、`latex`/`speech` 缺省，其余块 id/kind/text/order 完全不变（§六 AC4）。 |

> 总判定规则：全部 AC 为 PASS 且附加检查全过 → `PASS`（附加检查见 §七）。

## 三、通过 / 失败原因

全部 AC 达成，无 FAIL / BLOCKED。

- **AC1**：`shapes.ts` 对 `mc:AlternateContent` 先走 `mc:Choice`，只有 Choice 产不出任何可读块（既无 `m:oMath` 也无文本）时才回退 `mc:Fallback` 并记 `formula_fallback` 警告；`formula.ts` 用 `fast-xml-parser` 的 `preserveOrder` 二次解析按文档序拼 `m:t`。真实样本上「解析 41 / 真值 41 / 匹配 41」，且验收方用**自写**标签扫描（不引用 `omml-truth.ts`）与 PowerShell 原生 ZIP 读取两种独立方式复核，结论一致。
- **AC2**：成功转写才写 `latex`/`speech`；验收方在真实样本 41 个公式上用注入替身产出 6 种 LaTeX，KaTeX 解析错误 0，负例 4/4 抛错。**注意**：显示端（`apps/*`）目前没有任何数学渲染器，KaTeX 只作测试期渲染适配器（见 §八 疑问 1）。
- **AC3**：`isAcceptable` 要求 `latex` 与 `speech` 均非空且 `speech` 不含反斜杠；违规时返回 `failed` 且不写任何字段。验收方用「奇数序号夹带 `\frac`、偶数序号合格」的替身验证：20 条 ok 全部合格、21 条被拒且块上无 `latex`/`speech`，`text` 未被改写。
- **AC4**：`withVisionTimeout`（Web 标准 `setTimeout` + `AbortController`）在超时后同时 abort 与 reject；`transcribeFormulas` 对失败/超时一律原样保留块。41 个公式全部 `timeout`、75 页 schema 全通过、输入页未被改写。

**覆盖充分性判断（不只看文件名）**

- 强项：真实样本 + 独立真值双路复核；Choice/Fallback 五种组合的可控 OOXML；超时/抛错/不合格返回值三类失败路径；成功路径验证「旁路字段不回写 `text`、输入页不被改写」。
- 不足 1：AC2 的 LaTeX 来自注入替身而非真实 vision（生产 provider 归 AGENT-02，本轮无真实 vision 密钥），因此 AC2 验证的是「转写链路 + 渲染器契约」，不是真实转写质量；与 `feature_list.json` 的 check 措辞（「通过渲染测试适配器对非空 LaTeX 样本执行解析」）一致。
- 不足 2：真实样本的 41 个公式全部位于 `mc:Choice` 内、`mc:Fallback` 全是图片，`fallbackOccurrences = 0`，因此「Fallback 内含 `m:oMath`」这一组合只有合成夹具覆盖、没有真实样本覆盖。
- 不足 3：公式块只在 `p:sp`（有 `p:txBody`）上产出；`p:graphicFrame` / `p:pic` 内的 `m:oMath` 不会被产出（本样本未出现，未构成召回损失）。

## 四、复现步骤

> 环境：Windows 11 / PowerShell 7 / Node 22.20.0 / pnpm 11。以下命令逐条可复制执行；探针脚本一律写到 `$env:TEMP`，不写入仓库。

```powershell
# 0) 确认基线与待验收工作区
cd H:/ExamGraph/.worktrees/parse-05-10
git rev-parse HEAD
git status --short

# 1) AC1 真实样本召回（开发者脚本）
pnpm parse05:recall

# 2) AC1 独立清点（PowerShell 原生 ZIP，不经任何仓库代码）
Add-Type -AssemblyName System.IO.Compression.FileSystem
$p = (Resolve-Path 'data/fixtures/pptx/discrete-math/10-groups-and-rings.pptx').Path
$zip = [System.IO.Compression.ZipFile]::OpenRead($p)
$slideEntries = $zip.Entries | Where-Object { $_.FullName -match '^ppt/slides/slide\d+\.xml$' }
$total = 0; $visible = 0; $hidden = 0; $fallbackCount = 0; $nonEmpty = 0; $nested = 0
foreach ($e in $slideEntries) {
  $sr = New-Object System.IO.StreamReader($e.Open()); $xml = $sr.ReadToEnd(); $sr.Close()
  if ($xml -match '<p:sld[^>]*show="0"') { $hidden++; continue }
  $visible++
  $all = [regex]::Matches($xml, '<m:oMath(?=[\s/>])').Count
  $noFb = [regex]::Replace($xml, '<mc:Fallback[\s\S]*?</mc:Fallback>', '')
  $fallbackCount += $all - [regex]::Matches($noFb, '<m:oMath(?=[\s/>])').Count
  $total += $all
  $pairs = [regex]::Matches($noFb, '<m:oMath(?:\s[^>]*)?>([\s\S]*?)</m:oMath>')
  $nested += ([regex]::Matches($noFb, '<m:oMath(?=[\s/>])').Count - $pairs.Count)
  foreach ($m in $pairs) {
    $t = -join ([regex]::Matches($m.Groups[1].Value, '<m:t(?:\s[^>]*)?>([^<]*)</m:t>') | ForEach-Object { $_.Groups[1].Value })
    if ($t.Trim() -ne '') { $nonEmpty++ }
  }
}
"slides_in_zip=$($slideEntries.Count) visible=$visible hidden=$hidden"
"oMath_open_tags_visible=$total oMath_in_mcFallback=$fallbackCount"
"non_greedy_pairs_mismatch=$nested"
"top_level_nonEmpty_oMath_outside_fallback=$nonEmpty"
$zip.Dispose()

# 3) AC1 独立召回（自写标签扫描 + parsePptx，多重集匹配；不引用 omml-truth.ts）
$code = @'
import { readFileSync } from "node:fs";
import { unzipPptx } from "H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/pptx/unzip.js";
import { parsePptx } from "H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/index.js";
const bytes = new Uint8Array(readFileSync("H:/ExamGraph/.worktrees/parse-05-10/data/fixtures/pptx/discrete-math/10-groups-and-rings.pptx"));
const pkg = unzipPptx(bytes);
const names = pkg.paths.filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n));
const decode = (s) => s.replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const truth = []; let hidden = 0;
for (const n of names) {
  const xml = pkg.text(n); if (xml === undefined) continue;
  if (/<p:sld[^>]*show="0"/.test(xml)) { hidden++; continue; }
  const noFb = xml.replace(/<mc:Fallback[\s\S]*?<\/mc:Fallback>/g, "");
  for (const m of noFb.matchAll(/<m:oMath(?:\s[^>]*)?>([\s\S]*?)<\/m:oMath>/g)) {
    const t = [...m[1].matchAll(/<m:t(?:\s[^>]*)?>([^<]*)<\/m:t>/g)].map((x) => decode(x[1])).join("");
    if (t.trim() !== "") truth.push(t);
  }
}
const parsed = parsePptx(bytes, { docId: "verify" });
const got = parsed.pages.flatMap((p) => p.blocks.filter((b) => b.kind === "formula").map((b) => b.text));
const pool = new Map(); for (const t of truth) pool.set(t, (pool.get(t) ?? 0) + 1);
let matched = 0; const extra = [];
for (const g of got) { const c = pool.get(g) ?? 0; if (c > 0) { matched++; pool.set(g, c - 1); } else extra.push(g); }
const missing = [...pool.entries()].filter(([, c]) => c > 0).map(([t, c]) => `${c}x ${t}`);
console.log(JSON.stringify({ slideFiles: names.length, hiddenSlides: hidden, pagesParsed: parsed.pages.length,
  truth: truth.length, parsedFormulaBlocks: got.length, matched, recall: truth.length ? matched / truth.length : 0,
  extra, missing, formulaFallbackWarnings: parsed.warnings.filter((w) => w.code === "formula_fallback").length,
  sampleTruthTexts: truth.slice(0, 5), sampleParsedTexts: got.slice(0, 5) }, null, 2));
'@
$code | Out-File -FilePath "$env:TEMP\verify-parse05-ac1.ts" -Encoding utf8
pnpm exec tsx "$env:TEMP\verify-parse05-ac1.ts"

# 4) AC1 可控 OOXML（Choice / Fallback 五例，验收方自写断言）
$code = @'
import { parsePptx } from "H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/index.js";
import { buildPptx } from "H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/testing/pptx-builder.js";
const ALT = { x: 838200, y: 2500000, cx: 4000000, cy: 1000000 };
const alt = (extra) => ({ id: 2, name: "Alt 2", kind: "alternate", ...ALT, ...extra });
const one = (shapes) => ({ title: "t", order: [1], slides: [{ fileIndex: 1, shapes }] });
const cases = [
  ["A. Choice 含 oMath + Fallback 图片", alt({ choiceMath: [["E", "=", "m", "c", "2"]], fallback: "image" })],
  ["B. Choice 只有文本 + Fallback 图片", alt({ choiceParagraphs: ["纯文本分支"], fallback: "image" })],
  ["C. Choice 空 + Fallback 图片", alt({ choiceParagraphs: [""], fallback: "image" })],
  ["D. Choice 空 + 无 Fallback", alt({ choiceParagraphs: [""] })],
  ["E. Choice 两个 oMath(m:oMathPara) + Fallback 图片", alt({ mathPara: true, choiceMath: [["a", "+", "b"], ["c", "=", "d"]], fallback: "image" })],
];
for (const [name, shape] of cases) {
  const { pages, warnings } = parsePptx(buildPptx(one([shape])), { docId: "verify" });
  console.log(name);
  console.log("  blocks  :", JSON.stringify(pages[0].blocks.map((b) => ({ id: b.id, kind: b.kind, text: b.text }))));
  console.log("  warnings:", JSON.stringify(warnings));
}
'@
$code | Out-File -FilePath "$env:TEMP\verify-parse05-ac1-fixture.ts" -Encoding utf8
pnpm exec tsx "$env:TEMP\verify-parse05-ac1-fixture.ts"

# 5) AC1 开发者确定性用例（verbose）
pnpm --filter @examgraph/docparse test -- pptx-formula -t "PARSE-05 AC1" --reporter=verbose

# 6) AC2 渲染器（真实样本 41 公式 + 4 条负例）
$code = @'
import { readFileSync } from "node:fs";
import { parsePptx, transcribeFormulas } from "H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/index.js";
import { renderToString } from "H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/node_modules/katex/dist/katex.mjs";
const LATEX = ["E = mc^2", "\\frac{a}{b}", "\\sum_{i=1}^{n} x_i", "\\sqrt{x^2 + y^2}", "\\int_0^1 x^2 \\, dx", "\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}"];
const SPEECH = ["E 等于 m 乘以 c 的平方", "a 除以 b", "x i 从一到 n 求和", "根号下 x 平方加 y 平方", "零到一上 x 平方的积分", "二阶矩阵 a b c d"];
async function main() {
  const bytes = new Uint8Array(readFileSync("H:/ExamGraph/.worktrees/parse-05-10/data/fixtures/pptx/discrete-math/10-groups-and-rings.pptx"));
  const { pages } = parsePptx(bytes, { docId: "verify" });
  let n = 0;
  const adapter = { transcribe: async () => { const i = n % LATEX.length; n += 1; return { latex: LATEX[i], speech: SPEECH[i] }; } };
  const { pages: out, results } = await transcribeFormulas(pages, adapter);
  const ok = results.filter((r) => r.status === "ok");
  const renderErrors = [];
  for (const r of ok) { try { renderToString(r.latex ?? "", { throwOnError: true, output: "html" }); } catch (e) { renderErrors.push(`${r.blockId}: ${(e as Error).message}`); } }
  const negatives = ["\\frac{", "\\notacommand{x}", "x^{", "\\begin{pmatrix} a & b"];
  const negativeThrew = [];
  for (const bad of negatives) { try { renderToString(bad, { throwOnError: true, output: "html" }); negativeThrew.push({ input: bad, threw: false }); } catch { negativeThrew.push({ input: bad, threw: true }); } }
  const blockLatex = out.flatMap((p) => p.blocks.filter((b) => b.kind === "formula")).map((b) => b.latex);
  const katexPkg = JSON.parse(readFileSync("H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/node_modules/katex/package.json", "utf8"));
  console.log(JSON.stringify({ katexVersion: katexPkg.version, formulaBlocks: blockLatex.length, transcriptionsOk: ok.length,
    distinctLatexWritten: [...new Set(blockLatex)], renderErrors, negativeControls: negativeThrew }, null, 2));
}
void main();
'@
$code | Out-File -FilePath "$env:TEMP\verify-parse05-ac2.ts" -Encoding utf8
pnpm exec tsx "$env:TEMP\verify-parse05-ac2.ts"
pnpm --filter @examgraph/docparse test -- formula-latex-render --reporter=verbose

# 7) AC3 speech 合格性 + 超时对照（真实样本）
$code = @'
import { readFileSync } from "node:fs";
import { parsePptx, transcribeFormulas } from "H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/index.js";
async function main() {
  const bytes = new Uint8Array(readFileSync("H:/ExamGraph/.worktrees/parse-05-10/data/fixtures/pptx/discrete-math/10-groups-and-rings.pptx"));
  const { pages } = parsePptx(bytes, { docId: "verify" });
  const before = pages.flatMap((p) => p.blocks.filter((b) => b.kind === "formula"));
  let n = 0;
  const adapter = { transcribe: async () => { n += 1;
    if (n % 2 === 1) return { latex: `x_{${n}}`, speech: `\\frac{1}{${n}} 的读法` };
    return { latex: `x_{${n}}`, speech: `第 ${n} 个公式的口语读法` }; } };
  const { pages: out, results } = await transcribeFormulas(pages, adapter);
  const ok = results.filter((r) => r.status === "ok");
  const failed = results.filter((r) => r.status === "failed");
  const formulasAfter = out.flatMap((p) => p.blocks.filter((b) => b.kind === "formula"));
  const withLatex = formulasAfter.filter((b) => b.latex !== undefined);
  const violations = withLatex.filter((b) => typeof b.speech !== "string" || b.speech.trim() === "" || b.speech.includes("\\"));
  const textUnchanged = formulasAfter.every((b, i) => b.text === before[i].text);
  const rejectedBlocks = formulasAfter.filter((b) => b.latex === undefined);
  const hanging = { transcribe: () => new Promise(() => {}) };
  const t = await transcribeFormulas(pages, hanging, { timeoutMs: 30 });
  const timeoutWithFields = t.pages.flatMap((p) => p.blocks).filter((b) => b.speech !== undefined || b.latex !== undefined).length;
  console.log(JSON.stringify({ formulaBlocks: before.length, visionCalls: results.length, ok: ok.length, failed: failed.length,
    blocksWithLatex: withLatex.length, speechViolations: violations.map((b) => ({ id: b.id, speech: b.speech })),
    rejectedBlocksWithoutLatexOrSpeech: rejectedBlocks.length, formulaTextUnchanged: textUnchanged,
    okSampleSpeech: ok.slice(0, 3).map((r) => ({ blockId: r.blockId, speech: r.speech })),
    timeoutControl: { records: t.results.length, statuses: [...new Set(t.results.map((r) => r.status))], blocksWithLatexOrSpeech: timeoutWithFields } }, null, 2));
}
void main();
'@
$code | Out-File -FilePath "$env:TEMP\verify-parse05-ac3.ts" -Encoding utf8
pnpm exec tsx "$env:TEMP\verify-parse05-ac3.ts"

# 8) AC4 超时回退（真实样本 + DocPageSchema）
$code = @'
import { readFileSync } from "node:fs";
import { parsePptx, transcribeFormulas } from "H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/index.js";
import { unzipPptx } from "H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/pptx/unzip.js";
import { DocPageSchema } from "H:/ExamGraph/.worktrees/parse-05-10/packages/schema/src/index.js";
async function main() {
  const bytes = new Uint8Array(readFileSync("H:/ExamGraph/.worktrees/parse-05-10/data/fixtures/pptx/discrete-math/10-groups-and-rings.pptx"));
  const parsed = parsePptx(bytes, { docId: "verify" });
  const snap = (pages) => pages.map((p) => p.blocks.map((b) => ({ id: b.id, kind: b.kind, text: b.text, order: b.order, role: b.role })));
  const before = snap(parsed.pages);
  const pkg = unzipPptx(bytes);
  const decode = (s) => s.replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
  const truth = [];
  for (const n of pkg.paths.filter((x) => /^ppt\/slides\/slide\d+\.xml$/.test(x))) {
    const xml = pkg.text(n); if (xml === undefined) continue;
    if (/<p:sld[^>]*show="0"/.test(xml)) continue;
    const noFb = xml.replace(/<mc:Fallback[\s\S]*?<\/mc:Fallback>/g, "");
    for (const m of noFb.matchAll(/<m:oMath(?:\s[^>]*)?>([\s\S]*?)<\/m:oMath>/g)) {
      const t = [...m[1].matchAll(/<m:t(?:\s[^>]*)?>([^<]*)<\/m:t>/g)].map((x) => decode(x[1])).join("");
      if (t.trim() !== "") truth.push(t);
    }
  }
  const hanging = { transcribe: () => new Promise(() => {}) };
  const started = Date.now();
  const { pages: out, results } = await transcribeFormulas(parsed.pages, hanging, { timeoutMs: 30 });
  const elapsedMs = Date.now() - started;
  const schemaErrors = [];
  for (const p of out) { try { DocPageSchema.parse(p); } catch (e) { schemaErrors.push({ page: p.page, message: String(e).slice(0, 200) }); } }
  const after = snap(out);
  const structureSame = JSON.stringify(before) === JSON.stringify(after);
  const formulas = out.flatMap((p) => p.blocks.filter((b) => b.kind === "formula"));
  const withFields = formulas.filter((b) => b.latex !== undefined || b.speech !== undefined).length;
  const pool = new Map(); for (const t of truth) pool.set(t, (pool.get(t) ?? 0) + 1);
  let matched = 0; const unmatched = [];
  for (const f of formulas) { const c = pool.get(f.text) ?? 0; if (c > 0) { matched++; pool.set(f.text, c - 1); } else unmatched.push(f.text); }
  const inputUntouched = parsed.pages.every((p) => p.blocks.every((b) => b.latex === undefined && b.speech === undefined));
  console.log(JSON.stringify({ pages: out.length, schemaErrors, formulaBlocks: formulas.length,
    formulaTextsMatchingOriginalMt: matched, unmatchedFormulaTexts: unmatched, blocksWithLatexOrSpeech: withFields,
    allBlocksIdsKindsTextsOrdersUnchanged: structureSame, inputPagesNotMutated: inputUntouched,
    statuses: [...new Set(results.map((r) => r.status))], records: results.length, elapsedMs }, null, 2));
}
void main();
'@
$code | Out-File -FilePath "$env:TEMP\verify-parse05-ac4.ts" -Encoding utf8
pnpm exec tsx "$env:TEMP\verify-parse05-ac4.ts"
```

**复现稳定性**：每次必现。真实样本与夹具均为确定性输入；超时用例使用 30 ms 预算，41 次串行调用实测 1316 ms（≈41×30 ms + 开销），不依赖机器速度。

**最小复现数据**：`data/fixtures/pptx/discrete-math/10-groups-and-rings.pptx`（SHA-256 `89791D34A5D64D4EAD0DE27DCF91B7D7117EC294379DA22E2FB5140B392CFAF8`，验收方 `Get-FileHash` 复核一致）。

## 五、解决方案

本轮无 FAIL / BLOCKED，无需修复。以下为建议性改进（不影响本轮判定）：

**建议 A（AC2 口径收敛）**
- 改动文件：`packages/docparse/src/__tests__/formula-latex-render.test.ts`（或新增 WEB 侧渲染器选型记录）
- 改动内容：待 WEB 侧确定学习页数学渲染器后，把渲染适配器换成显示端实际使用的库，或在 `docs/upstream-reuse.md` 明确「KaTeX 即显示端渲染器」并接入 `apps/web`
- 回归风险：无（当前仅测试期使用）
- 预计工作量：0.5 小时（记录）/ 2 小时（接入 WEB）
- 需复跑 AC：AC2

**建议 B（真实 Fallback 公式样本）**
- 改动内容：若后续拿到「`mc:Fallback` 内含 `m:oMath`」的真实课件，补一条召回守卫；当前该组合只有合成夹具覆盖
- 回归风险：新增守卫可能暴露 `readTextShape` 只在 `p:sp` 产出公式块的限制
- 预计工作量：1 小时
- 需复跑 AC：AC1

## 六、证据附录

### AC1

**执行命令**

```powershell
cd H:/ExamGraph/.worktrees/parse-05-10
pnpm parse05:recall
# 以及 §四 步骤 2（PowerShell 独立清点）、步骤 3（自写扫描召回）、步骤 4（可控 OOXML）、步骤 5（开发者用例 verbose）
```

**真实输出**

```text
$ tsx scripts/parse05-formula-recall.ts
discrete-math: 页 75 / m:oMath 出现 41（Fallback 0） / 真值 41 / 解析 41 / 匹配 41 / 召回 100.0%

EXIT=0
```

```text
slides_in_zip=75 visible=75 hidden=0
oMath_open_tags_visible=41 oMath_in_mcFallback=0
oMathPara_tags=3 oMathPr_tags=0
non_greedy_pairs_mismatch(嵌套或自闭合)=0
top_level_nonEmpty_oMath_outside_fallback=41
```

```text
{
  "slideFiles": 75,
  "hiddenSlides": 0,
  "pagesParsed": 75,
  "truth": 41,
  "parsedFormulaBlocks": 41,
  "matched": 41,
  "recall": 1,
  "extra": [],
  "missing": [],
  "formulaFallbackWarnings": 0,
  "sampleTruthTexts": [
    "⨂",
    "⨂ ",
    "⨂",
    "−𝟐−𝟑=−𝟐−𝟏𝟑=𝟐+𝟐+𝟐=𝟔",
    "𝑍5∗=1,2,3,4,对于∀𝑥,𝑦∈𝑍5∗,𝑥⨂𝑦=𝑥𝑦 𝑚𝑜𝑑 5"
  ],
  "sampleParsedTexts": [
    "𝒙𝟓=𝒙𝟏⨁𝒙𝟐⨁𝒙𝟑,𝒙𝟔=𝒙𝟏⨁𝒙𝟐⨁𝒙𝟒,𝒙𝟕=𝒙𝟏⨁𝒙𝟑⨁𝒙𝟒",
    "⨂",
    "⨂ ",
    "⨂",
    "−𝟐−𝟑=−𝟐−𝟏𝟑=𝟐+𝟐+𝟐=𝟔"
  ]
}

EXIT=0
```

> 说明：`sampleTruthTexts` 与 `sampleParsedTexts` 的首项不同，是因为验收方探针按**文件名序**（slide1、slide10、…）扫描，而 `parsePptx` 按 `p:sldIdLst` 演示序输出；两者按多重集匹配后 `matched = 41`、`extra = []`、`missing = []`。

```text
A. Choice 含 oMath + Fallback 图片
  blocks  : [{"id":"sp2","kind":"formula","text":"E=mc2"}]
  warnings: []
B. Choice 只有文本 + Fallback 图片
  blocks  : [{"id":"sp2","kind":"text","text":"纯文本分支"}]
  warnings: []
C. Choice 空 + Fallback 图片
  blocks  : [{"id":"sp2","kind":"image","text":""}]
  warnings: [{"code":"formula_fallback","page":1,"message":"mc:Choice 无可读内容（无 m:oMath 也无文本），回退 mc:Fallback","blockId":"sp2"}]
D. Choice 空 + 无 Fallback
  blocks  : []
  warnings: []
E. Choice 两个 oMath(m:oMathPara) + Fallback 图片
  blocks  : [{"id":"sp2!f1","kind":"formula","text":"a+b"},{"id":"sp2!f2","kind":"formula","text":"c=d"}]
  warnings: []

EXIT=0
```

```text
$ vitest run "pptx-formula" "-t" "PARSE-05 AC1" "--reporter=verbose"

 RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/packages/docparse

 ✓ src/__tests__/pptx-formula.test.ts > PARSE-05 AC1 —— mc:AlternateContent 与 m:oMath > Choice 含单个 oMath 时产出一个 formula 块，text 为 m:t 按文档序精确拼接 17ms
 ✓ src/__tests__/pptx-formula.test.ts > PARSE-05 AC1 —— mc:AlternateContent 与 m:oMath > 同一形状含多个 oMath 时逐个成块，id 形如 sp2!f1 / sp2!f2 7ms
 ✓ src/__tests__/pptx-formula.test.ts > PARSE-05 AC1 —— mc:AlternateContent 与 m:oMath > m:oMathPara 包裹的多个 oMath 同样逐个成块 7ms
 ✓ src/__tests__/pptx-formula.test.ts > PARSE-05 AC1 —— mc:AlternateContent 与 m:oMath > Choice 同时有文本与公式时文本取 sp2、公式取 sp2!f1，互不撞号 4ms
 ✓ src/__tests__/pptx-formula.test.ts > PARSE-05 AC1 —— mc:AlternateContent 与 m:oMath > Choice 含 oMath 时优先 Choice，不产出 Fallback 图片 5ms
 ✓ src/__tests__/pptx-formula.test.ts > PARSE-05 AC1 —— mc:AlternateContent 与 m:oMath > Choice 有可读文本时优先 Choice，不产出 Fallback 图片 4ms
 ✓ src/__tests__/pptx-formula.test.ts > PARSE-05 AC1 —— mc:AlternateContent 与 m:oMath > Choice 无 oMath 也无文本时回退 Fallback 图片并记 formula_fallback 3ms
 ✓ src/__tests__/pptx-formula.test.ts > PARSE-05 AC1 —— mc:AlternateContent 与 m:oMath > 没有 Fallback 时仍走 Choice，空 Choice 不产出块也不记回退警告 3ms
 ✓ src/__tests__/pptx-formula.test.ts > PARSE-05 AC1 —— mc:AlternateContent 与 m:oMath > m:r 与 m:sSub 交错时 m:t 仍按文档序拼接（同名兄弟节点不得被聚成数组） 7ms
 ✓ src/__tests__/pptx-formula.test.ts > PARSE-05 AC1 —— mc:AlternateContent 与 m:oMath > 同页其余块与公式块共存且阅读顺序连续 4ms
 ↓ src/__tests__/pptx-formula.test.ts > PARSE-05 AC3/AC4 —— vision 转写与回退 > 成功转写写入 latex 与 speech，text 保持线性原文
 ↓ src/__tests__/pptx-formula.test.ts > PARSE-05 AC3/AC4 —— vision 转写与回退 > 超时时保留公式线性文本，同页其余块正常，无伪造转写
 ↓ src/__tests__/pptx-formula.test.ts > PARSE-05 AC3/AC4 —— vision 转写与回退 > speech 含反斜杠命令视为失败，不写入任何字段
 ↓ src/__tests__/pptx-formula.test.ts > PARSE-05 AC3/AC4 —— vision 转写与回退 > latex 或 speech 为空视为失败，不写入任何字段
 ↓ src/__tests__/pptx-formula.test.ts > PARSE-05 AC3/AC4 —— vision 转写与回退 > vision 抛错时按失败降级，其余公式继续转写
 ↓ src/__tests__/pptx-formula.test.ts > PARSE-05 AC3/AC4 —— vision 转写与回退 > 没有 formula 块时不调用 vision

 Test Files  1 passed (1)
      Tests  10 passed | 6 skipped (16)
   Start at  13:52:40
   Duration  680ms (import 58%, transform 20%, tests 18%, worker 3%)


EXIT=0
```

**判定**：PASS（真实真值 41 > 0；匹配 41、召回 100.0% ≥ 80%；确定性夹具单列，Fallback 产出 image 块并记 `formula_fallback`）

### AC2

**执行命令**

```powershell
cd H:/ExamGraph/.worktrees/parse-05-10
pnpm exec tsx "$env:TEMP\verify-parse05-ac2.ts"   # 见 §四 步骤 6
pnpm --filter @examgraph/docparse test -- formula-latex-render --reporter=verbose
```

**真实输出**

```text
{
  "katexVersion": "0.19.1",
  "formulaBlocks": 41,
  "transcriptionsOk": 41,
  "distinctLatexWritten": [
    "E = mc^2",
    "\\frac{a}{b}",
    "\\sum_{i=1}^{n} x_i",
    "\\sqrt{x^2 + y^2}",
    "\\int_0^1 x^2 \\, dx",
    "\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}"
  ],
  "renderErrors": [],
  "negativeControls": [
    { "input": "\\frac{", "threw": true },
    { "input": "\\notacommand{x}", "threw": true },
    { "input": "x^{", "threw": true },
    { "input": "\\begin{pmatrix} a & b", "threw": true }
  ]
}

EXIT=0
```

```text
$ vitest run "formula-latex-render" "--reporter=verbose"

 RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/packages/docparse

 ✓ src/__tests__/formula-latex-render.test.ts > PARSE-05 AC2 —— LaTeX 可被数学渲染器解析 > 成功转写的 LaTeX 渲染错误数为 0 24ms
 ✓ src/__tests__/formula-latex-render.test.ts > PARSE-05 AC2 —— LaTeX 可被数学渲染器解析 > 负例对照：非法 LaTeX 会让渲染适配器抛错 1ms
 ✓ src/__tests__/formula-latex-render.test.ts > PARSE-05 AC3 —— speech 非空且不含反斜杠命令 > 成功转写的块违规数为 0 7ms

 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  13:54:20
   Duration  684ms (import 66%, transform 22%, tests 9%)


EXIT=0
```

**判定**：PASS（转写数 41 > 0，渲染错误数 0；负例 4/4 抛错证明检查有效）

### AC3

**执行命令**

```powershell
cd H:/ExamGraph/.worktrees/parse-05-10
pnpm exec tsx "$env:TEMP\verify-parse05-ac3.ts"   # 见 §四 步骤 7
```

**真实输出**

```text
{
  "formulaBlocks": 41,
  "visionCalls": 41,
  "ok": 20,
  "failed": 21,
  "blocksWithLatex": 20,
  "speechViolations": [],
  "rejectedBlocksWithoutLatexOrSpeech": 21,
  "formulaTextUnchanged": true,
  "okSampleSpeech": [
    { "blockId": "sp730115!f1", "speech": "第 2 个公式的口语读法" },
    { "blockId": "sp730115!f3", "speech": "第 4 个公式的口语读法" },
    { "blockId": "sp2!f1", "speech": "第 6 个公式的口语读法" }
  ],
  "timeoutControl": {
    "records": 41,
    "statuses": [ "timeout" ],
    "blocksWithLatexOrSpeech": 0
  }
}

EXIT=0
```

**判定**：PASS（成功转写 20 > 0，违规 0；超时对照组 41 条无 speech/latex）

### AC4

**执行命令**

```powershell
cd H:/ExamGraph/.worktrees/parse-05-10
pnpm exec tsx "$env:TEMP\verify-parse05-ac4.ts"   # 见 §四 步骤 8
```

**真实输出**

```text
{
  "pages": 75,
  "schemaErrors": [],
  "formulaBlocks": 41,
  "formulaTextsMatchingOriginalMt": 41,
  "unmatchedFormulaTexts": [],
  "blocksWithLatexOrSpeech": 0,
  "allBlocksIdsKindsTextsOrdersUnchanged": true,
  "inputPagesNotMutated": true,
  "statuses": [ "timeout" ],
  "records": 41,
  "elapsedMs": 1316
}

EXIT=0
```

**判定**：PASS（kind=formula、text 仍为线性原文且与自写扫描的原始 `m:t` 41/41 一致、可选 latex/speech 缺省、无伪造成功转写、整份 DocPage 通过 schema）

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | **PASS（退出码 0）** | 同基线全量检查原文（lint / typecheck / 全量测试 / 包边界 / strict 正反例 + `VERIFY_EXIT=0`）归档于 `qa_reports/PARSE-10-round1.md` §七「`pnpm verify` 全量原文」。首次（后台）执行时 `scripts/export-json-schema.test.ts` 把 `packages/schema/schemas/*.json`（32 个）由 CRLF 改写为 LF，该次后台 stdout 未能取回，故不引用其判定；复跑后 `git diff --ignore-cr-at-eol --stat packages/schema/schemas` 无差异行（仅换行符），候选代码未被改动 |
| 本 feature 的公开契约 | PASS | `git status --short` 无 `packages/schema/**` 改动（`DocBlock`/`DocPage` 字段未变，`caption`/`keyTerms`/`latex`/`speech` 本就存在）；`packages/docparse/src/index.ts` 仅**新增**导出（`collectFormulaTexts`/`transcribeFormulas`/`withVisionTimeout` 等），无删除或签名变更；`apps/api`、`apps/web` 未改动，无 API 路径变化 |
| ADR-3 包边界 | PASS | 新增 `src/pptx/formula.ts`、`src/vision.ts`、`src/vlm.ts` 只用 Web 标准（`setTimeout`/`AbortController`）与既有 `fast-xml-parser`；`Grep 'katex\|node:\|process\.'` 在 `packages/docparse/src` 仅命中注释与 `src/__tests__/formula-latex-render.test.ts` 的 `import { renderToString } from 'katex'`（测试文件），运行时源码无 `node:*` |
| 无密钥入库 | PASS | 对全部候选改动/新增文件执行 `Select-String 'sk-[A-Za-z0-9]{10,}\|Bearer [A-Za-z0-9]\|api[_-]?key\s*[:=]\s*["''][^"'']{8,}\|DASHSCOPE_API_KEY\|OPENAI_API_KEY'` → 无命中；`pnpm-lock.yaml` 仅新增 `katex@0.19.1` + 其依赖 `commander@15.1.0`（devDependency） |
| 新增依赖报审 | 需负责人确认 | `katex@0.19.1` 落在 `@examgraph/docparse` 的 **devDependencies**，`docs/upstream-reuse.md` 与 `docs/handoff.md` §五 记为「2026-12-10 负责人批准」。该批准声明由开发方写入，验收方无法独立核验（见 §八 疑问 1） |

## 八、规格疑问（可选）

- **疑问 1（AC2 的「显示端数学渲染器」目前不存在）**：`feature_list.json` PARSE-05 AC2 的 criterion 写「成功转写的 LaTeX 可由**显示端**的数学渲染器解析」，但 `apps/*` 全仓检索 `katex|mathjax|latex|renderMath` **零命中**——显示端尚无任何数学渲染器。本轮用 `katex@0.19.1`（devDependency）作测试期渲染适配器，`docs/upstream-reuse.md` 明确「学习页最终用哪个数学渲染器由 WEB 侧另行选型」。
  - 建议：负责人确认「AC2 在 WEB 侧渲染器落地前，以测试期适配器判定」这一口径，并指定显示端渲染器（或明确 KaTeX 即显示端方案）；若要求显示端必须存在，则 AC2 需在 WEB 侧 feature 落地后复验。
  - 需裁决方：项目负责人（`docs/handoff.md` §五 已记「KaTeX 批准」，但该记录由开发方写入，验收方无法核验其真实性）。

- **疑问 2（真实公式样本的上游版权未声明）**：`data/fixtures/pptx/discrete-math/license.md` 自述「仓库的 MIT 许可只覆盖仓库所有者享有的权利；课件的上游版权（授课教师）未在仓库中声明」，并写明「对外分发前须由项目负责人终审来源与许可」。样本本身原样入库（SHA-256 与 manifest 一致），仅用于本地解析与验收评测。
  - 建议：负责人对该样本做一次来源/许可终审并留痕；若不接受，补一份上游授权更清晰的公式 PPTX（`m:oMath` 数量需重新清点并更新 `manifest.formulaSamples`）。
  - 需裁决方：项目负责人。

- **附注（不影响判定）**：`data/fixtures/pptx/manifest.json` 的 `updatedAt` 仍为 `2026-12-08`，而 `formulaSamples` 于 2026-12-10 新增；`scripts/track01-manifest.test.ts` 不校验该字段，故无守卫失败。

## 九、结论摘要（不超过 5 行）

PARSE-05 round 1 **PASS**：真实离散数学样本 41 个 `m:oMath` 全部召回（100%），Choice/Fallback 选择、LaTeX 可渲染、speech 合格、超时保留线性原文四条 AC 均由验收方独立复现通过。
附加检查中公开契约、包边界、密钥三项通过；`pnpm verify` 全量结果见 `qa_reports/PARSE-10-round1.md` §七。
遗留两项需负责人裁决：AC2「显示端渲染器」口径（当前仅测试期 KaTeX 适配器）、新样本上游版权终审。
建议下一轮：待 WEB 侧确定数学渲染器后复验 AC2；如拿到「Fallback 内含 oMath」的真实课件则补召回守卫。
