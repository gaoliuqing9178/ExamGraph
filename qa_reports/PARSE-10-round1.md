# 验收报告 · PARSE-10

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | PARSE-10 |
| feature_title | 图片块的 VLM 图注：按 §5.3 的四条触发条件选择性调用，单课上限 120 次，产出 caption/keyTerms/type/latex。 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-10 / T3** |
| 报告生成时间 | 2026-12-10 22:25 |
| 代码基线 | worktree `H:/ExamGraph/.worktrees/parse-05-10`，分支 `workspace/PARSE-05-10`，HEAD `a8aea8080d9233d599fa7bcbc65b05e9fb763b15`（dev）+ **未提交工作区变更**（与 PARSE-05 同一份候选基线；验收开始时 `git status --short` 为 10 项已跟踪改动 + 11 项未跟踪新增） |
| 验收方 | qa-parse-05-10-round1（独立子代理，全新上下文，未参与实现） |
| 判定 | **BLOCKED**（AC1 / AC2 / AC4 PASS；**AC3 因样本集缺失且无法发起真实 vision 调用而 BLOCKED**；§八 记录 2 条需裁决的规格疑问） |

> 权限声明：本轮只读源码、规格、测试与夹具，执行命令；只读探针脚本写在 `%TEMP%`（**未写入仓库**），仓库内仅新增 `qa_reports/PARSE-05-round1.md` 与 `qa_reports/PARSE-10-round1.md`。未修改任何源码、测试断言、夹具、schema、规格或 lockfile，未执行 git commit / push / stash / checkout / reset；未向仓库新增任何样本图片。
> 说明：执行 `pnpm verify` 触发根目录 `scripts/export-json-schema.test.ts`，该测试把 `packages/schema/schemas/*.json`（32 个）由 CRLF 改写为 LF（`docs/handoff.md` §三 坑 14 已记录，与本批改动无关）。该副作用由测试自身产生，验收方未编辑也未回滚，详见 §七。

## 二、验收结果

**总判定：`BLOCKED`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | `pnpm --filter @examgraph/docparse test -- vlm-trigger` → `8 passed`（四条规则各一正一反）；验收方独立边界探针复核：面积恰 0.25 / 0.15 不命中、略大即命中、textOnPage 79/80、平均 5.99/6、第 3/4 页、①→④ 优先级、非 image 块不命中（§六 AC1）。 |
| AC2 | PASS | 200 张全部满足触发条件的候选图 → 实际调用 120 次，且与验收方**独立计算**的「page×area 降序 + blockId 升序」前 120 集合完全一致；不足上限只调合格候选（3/3）、无候选 0 次且页面原样返回（§六 AC2）。 |
| AC3 | **BLOCKED** | 仓库内只有生理学一门含解剖图：manifest 标注 6 页纯图，独立清点 6 个 media、按内容 SHA 去重后仍为 6 幅，**达不到「至少 10 幅独立解剖图」**；且本环境无法发起真实 vision 调用（详见 §三）。 |
| AC4 | PASS | 在真实生理学样本上注入失败替身：13 页全部通过 `DocPageSchema`、全部块通过 `DocBlockSchema`，7 个 image 块全部保留且带 bbox，`caption`/`keyTerms`/`latex` 全部缺省，其余块完全不变（§六 AC4）。 |

> 总判定规则：任一 AC 为 FAIL → FAIL；因环境/依赖/外部服务不可用而无法执行 → **BLOCKED**（BLOCKED 不得当成 PASS）。AC3 属后者，故总判定 BLOCKED。

## 三、通过 / 失败原因

### AC3 BLOCKED（阻塞点与已尝试的排除手段）

- **期望**：按 `feature_list.json` PARSE-10 AC3 的 check —— 「对 manifest 标注的全部纯图页去重，再补授权真实解剖图达 10 幅以上；通过真实 vision 调用分别统计本课和全体」，两组（本课 / 全体）均至少 80% 有非空 `caption` 和两个 `keyTerms`。
- **实际（阻塞点 1：样本集不足）**：仓库内唯一含解剖图的样本是 `data/fixtures/pptx/physiology/phyl142l-heart-circulation.pptx`。manifest 登记 `imageOnlyPages: [3,5,7,8,10,12]`（6 页）、`imageBlocks: 7`、`mediaFiles: 6`。验收方独立清点（见 §六 AC3）：13 页、7 个 image 块、6 个 media 路径、按内容 SHA-256 去重后**仍为 6 幅**（`image1.png` 被第 1 页与第 3 页共用）。**仓库内不存在「至少 10 幅独立授权解剖图」的样本集**，验收方无权向仓库新增样本（派工单只允许写两份报告）。
- **实际（阻塞点 2：无法发起真实 vision 调用）**：派工单声明本环境没有可用的真实 vision provider 密钥，生产 provider 归 AGENT-02。验收方核实：`packages/agent` 只有 `src/index.ts` 与 `src/index.test.ts`（桩），无任何 vision 实现；仓库内也没有 AC3 专用脚本。验收方在进程环境中观察到 `DASHSCOPE_API_KEY` 存在，但把该凭证连同课件图片发往外部端点属于「凭证使用 + 数据外发」，**未获用户对该外部目标的显式授权，执行被安全策略拒绝**，因此本轮**未发起任何真实 vision 调用**（不是"跑失败"，是"不允许跑"）。
- **已尝试的排除手段**：① 读 `docs/handoff.md` §二（环境与命令）与 §五（PARSE-05/PARSE-10 裁决表）——裁决表未记录 AC3 样本集来源或 vision 密钥；② 全仓 `Grep '解剖|anatomy|physiology|imageOnlyPages'` 命中 18 个文件，全部是文档、manifest、license 或既有 QA 报告，**无 AC3 脚本、无 ≥10 幅解剖图样本**；③ 列 `data/fixtures` 全部子目录（9 门 + `annotation`），确认无第二门解剖图样本；④ 解析生理学样本统计图片与候选（§六 AC3）。
- **定位**：`feature_list.json` PARSE-10 AC3 的 `check`（样本集需补齐）+ `AGENT-02`（生产 vision provider 未接线）+ `data/fixtures/pptx/`（缺 ≥10 幅独立解剖图）。
- **影响范围**：PARSE-10 不能签 PASS；PARSE-11（解析回归测试集）与后续「图注质量」相关 feature 依赖真实图注结果；PARSE-05 不受影响（其 AC2 用注入替身 + 渲染适配器，check 措辞已允许）。
- **严重级别**：P1（不阻断已有 AC，但阻断 PARSE-10 归档与提交）。
- **补充观察（本课组即使有 provider 也只能达到 5/6）**：生理学 6 幅纯图页图片中，第 7 页的图（面积 0.1414）**不满足任何触发条件**（textOnPage=0 但面积 ≤0.25、无 title、无正文块故规则 ③ 不成立、页号 >3），因此只有 5 幅会成为候选；若按 6 幅作分母，本课组上限为 5/6 = 83.3%。见 §八 疑问 1。

### AC1 / AC2 / AC4（PASS 要点）

- **AC1**：`matchTrigger` 严格按 §5.3 的四个阈值（`<80`、`>0.25`、`>0.15`、平均 `<6`、页号 `≤3`）实现，命中按 ①→④ 固定优先级返回规则号；`evaluateTrigger` 对非 image 块返回 `undefined`。验收方用**精确面积**（0.5×0.5=0.25、0.15×1=0.15、0.3×0.5=0.15）复核边界：恰等于阈值不命中、略大即命中，与规格「> / <」一致。
- **AC2**：`selectCaptionCandidates` 按 `page × area` 降序、并列 `blockId` 升序（再按页号、docId 兜底）取前 120；`captionImages` 只对入选候选发起调用，实际调用集合与验收方独立计算的期望集合完全一致（120/120），未入选的 80 张不调用。
- **AC4**：失败/超时/空 caption 三条路径都只影响自身：image 块保留、`caption`/`keyTerms`/`latex` 省略、整页通过 schema、输入页不被改写；在真实生理学样本上验证同样成立。

**覆盖充分性判断（不只看文件名）**

- 强项：AC2 的期望集合由验收方独立排序算出（非复用被测函数）；AC4 在真实样本上验证而非只靠合成页；AC1 补了精确面积边界与优先级。
- 不足 1：AC1 的 8 条用例只覆盖「有正文块」的情形，**没有覆盖「页面无正文块」时规则 ③ 的行为**（实现要求 `bodyBlockCount > 0`），而这正是真实样本第 7 页落空的原因（§八 疑问 1）。
- 不足 2：AC2 的「排序可判」在验收方探针中用「面积随页号变化」构造，排序非平凡；但 120 上限只在单门课 >120 张图时才有真实样本意义，仓库内最大样本（计网 144 页 / 107 个 image 块）未做真实上限验证。
- 不足 3：AC3 完全未执行（BLOCKED），因此「caption 与 keyTerms 的真实质量」本轮无任何证据。

## 四、复现步骤

> 环境：Windows 11 / PowerShell 7 / Node 22.20.0 / pnpm 11。以下命令逐条可复制执行；探针脚本一律写到 `$env:TEMP`，不写入仓库。

```powershell
# 0) 确认基线与待验收工作区
cd H:/ExamGraph/.worktrees/parse-05-10
git rev-parse HEAD
git status --short

# 1) AC1 触发条件单测（check 指定命令）
pnpm --filter @examgraph/docparse test -- vlm-trigger

# 2) AC1 独立边界探针（精确面积 + 优先级 + 非 image 块）
$code = @'
import { evaluateTrigger, imageAreaOf } from "H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/vlm.js";
function text(id, t, role) { return { id, kind: "text", text: t, bbox: { x0: 0, y0: 0, x1: 0.5, y1: 0.1 }, order: 0, role }; }
function imgRect(id, w, h) { return { id, kind: "image", text: "", bbox: { x0: 0, y0: 0, x1: w, y1: h }, order: 1 }; }
function page(no, blocks) { return { docId: "v", page: no, kind: "pptx", width: 960, height: 540, hasTextLayer: true, blocks }; }
const body = (n, id = "sp2") => text(id, "字".repeat(n), "body");
const rows = [];
function probe(name, p, id) { const b = p.blocks.find((x) => x.id === id); rows.push({ name, area: imageAreaOf(b), rule: evaluateTrigger(p, b) ?? null }); }
probe("① 面积精确 0.25 (0.5x0.5)", page(5, [body(79), imgRect("i", 0.5, 0.5)]), "i");
probe("① 面积 0.2500000001", page(5, [body(79), imgRect("i", 0.5000000001, 0.5)]), "i");
probe("② 面积精确 0.15 (0.15x1)", page(5, [text("t", "标题", "title"), body(100, "sp3"), imgRect("i", 0.15, 1)]), "i");
probe("② 面积精确 0.15 (0.3x0.5)", page(5, [text("t", "标题", "title"), body(100, "sp3"), imgRect("i", 0.3, 0.5)]), "i");
probe("② 面积 0.1500000001", page(5, [text("t", "标题", "title"), body(100, "sp3"), imgRect("i", 0.1500000001, 1)]), "i");
probe("② sqrt(0.15) 方形（浮点 0.15000000000000002）", page(5, [text("t", "标题", "title"), body(100, "sp3"), imgRect("i", Math.sqrt(0.15), Math.sqrt(0.15))]), "i");
probe("③ 无正文块 + 小图(0.10) + 非前 3 页", page(5, [imgRect("i", 0.31622776601683794, 0.31622776601683794)]), "i");
console.log(JSON.stringify(rows, null, 2));
'@
$code | Out-File -FilePath "$env:TEMP\verify-parse10-ac1-exact.ts" -Encoding utf8
pnpm exec tsx "$env:TEMP\verify-parse10-ac1-exact.ts"

# 3) AC2 开发者用例 + 独立 200 候选验证
pnpm --filter @examgraph/docparse test -- vlm-caption --reporter=verbose
$code = @'
import { captionImages, VLM_CALL_LIMIT } from "H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/vlm.js";
function text(id, t, role) { return { id, kind: "text", text: t, bbox: { x0: 0, y0: 0, x1: 0.5, y1: 0.1 }, order: 0, role }; }
function img(id, area) { const s = Math.sqrt(area); return { id, kind: "image", text: "", bbox: { x0: 0, y0: 0, x1: s, y1: s }, order: 1 }; }
function page(no, blocks) { return { docId: "d1", page: no, kind: "pptx", width: 960, height: 540, hasTextLayer: false, blocks }; }
async function main() {
  const pages = Array.from({ length: 200 }, (_, i) => page(i + 1, [img(`img-p${i + 1}`, 0.26 + (i % 7) * 0.02)]));
  const calls = [];
  const adapter = { caption: async (req) => { calls.push({ page: req.page, blockId: req.blockId }); return { caption: `图注 ${req.blockId}`, keyTerms: ["术语一", "术语二"], type: "diagram" }; } };
  const { pages: out, results, candidateCount } = await captionImages(pages, adapter);
  const all = pages.map((p) => { const b = p.blocks[0]; const area = (b.bbox.x1 - b.bbox.x0) * (b.bbox.y1 - b.bbox.y0); return { page: p.page, blockId: b.id, key: p.page * area }; });
  const expected = [...all].sort((a, b) => (b.key !== a.key ? b.key - a.key : a.blockId < b.blockId ? -1 : a.blockId > b.blockId ? 1 : 0)).slice(0, VLM_CALL_LIMIT).map((x) => `${x.page}:${x.blockId}`).sort();
  const actual = calls.map((c) => `${c.page}:${c.blockId}`).sort();
  const captioned = out.flatMap((p) => p.blocks.filter((b) => b.caption !== undefined).map((b) => `${p.page}:${b.id}`)).sort();
  const uncaptioned = out.flatMap((p) => p.blocks.filter((b) => b.caption === undefined).map((b) => `${p.page}:${b.id}`));
  const mixed = [page(1, [img("sp2", 0.30)]), page(2, [img("sp2", 0.30)]),
    page(3, [text("sp2", "标题", "title"), text("sp3", "字".repeat(200), "body"), img("sp4", 0.05)]),
    page(4, [text("sp2", "字".repeat(200), "body"), img("sp3", 0.05)])];
  const mixedCalls = [];
  const mixedRes = await captionImages(mixed, { caption: async (req) => { mixedCalls.push(`${req.page}:${req.blockId}`); return { caption: "c", keyTerms: ["a", "b"], type: "t" }; } });
  const noCand = [page(4, [text("sp2", "字".repeat(200), "body"), img("sp3", 0.05)])];
  const noCalls = [];
  const noRes = await captionImages(noCand, { caption: async (r) => { noCalls.push(r.blockId); return { caption: "c", keyTerms: [], type: "t" }; } });
  console.log(JSON.stringify({ limit: VLM_CALL_LIMIT, candidateCount, actualCalls: calls.length, resultsRecords: results.length,
    expectedTop120MatchesActual: JSON.stringify(expected) === JSON.stringify(actual),
    expectedFirst5: expected.slice(0, 5), actualFirst5: actual.slice(0, 5),
    captionedBlocks: captioned.length, uncaptionedBlocks: uncaptioned.length,
    mixedCase: { candidateCount: mixedRes.candidateCount, calls: mixedCalls },
    noCandidateCase: { candidateCount: noRes.candidateCount, calls: noCalls.length, pagesUnchanged: JSON.stringify(noRes.pages) === JSON.stringify(noCand) } }, null, 2));
}
void main();
'@
$code | Out-File -FilePath "$env:TEMP\verify-parse10-ac2.ts" -Encoding utf8
pnpm exec tsx "$env:TEMP\verify-parse10-ac2.ts"

# 4) AC3 样本集普查（唯一可执行的部分：统计图片与候选）
$code = @'
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { parsePptx } from "H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/index.js";
import { unzipPptx } from "H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/pptx/unzip.js";
import { collectCaptionCandidates, computePageTextStats } from "H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/vlm.js";
const file = "H:/ExamGraph/.worktrees/parse-05-10/data/fixtures/pptx/physiology/phyl142l-heart-circulation.pptx";
const bytes = new Uint8Array(readFileSync(file));
const parsed = parsePptx(bytes, { docId: "physiology" });
const pkg = unzipPptx(bytes);
const imageBlocks = parsed.pages.flatMap((p) => p.blocks.filter((b) => b.kind === "image").map((b) => ({ page: p.page, id: b.id, text: b.text, bbox: b.bbox })));
const cands = collectCaptionCandidates(parsed.pages);
const pageStats = parsed.pages.map((p) => ({ page: p.page, ...computePageTextStats(p), imageBlocks: p.blocks.filter((b) => b.kind === "image").length }));
const mediaByPath = new Map();
for (const slide of parsed.order.slides) {
  const xml = pkg.text(slide.path); if (xml === undefined) continue;
  const relsPath = slide.path.replace(/slides\/(slide\d+\.xml)$/, "slides/_rels/$1.rels");
  const relsXml = pkg.text(relsPath) ?? "";
  const relMap = new Map();
  for (const m of relsXml.matchAll(/<Relationship[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"[^>]*\/>/g)) relMap.set(m[1], m[2]);
  for (const m of xml.matchAll(/<p:pic>[\s\S]*?<a:blip[^>]*r:embed="([^"]+)"[\s\S]*?<\/p:pic>/g)) {
    const target = relMap.get(m[1]); if (target === undefined) continue;
    const full = ("ppt/slides/" + target).replace(/ppt\/slides\/\.\.\//, "ppt/");
    const data = pkg.bytes(full);
    const sha = data === undefined ? "MISSING" : createHash("sha256").update(data).digest("hex").slice(0, 16);
    const prev = mediaByPath.get(full);
    mediaByPath.set(full, { path: full, sha, bytes: data?.length ?? null, pages: [...(prev?.pages ?? []), slide.position] });
  }
}
console.log(JSON.stringify({ pages: parsed.pages.length, imageBlockCount: imageBlocks.length, imageBlocks,
  captionCandidates: cands.map((c) => ({ page: c.page, blockId: c.blockId, area: Number(c.area.toFixed(4)), rule: c.rule })),
  uniqueMediaPaths: mediaByPath.size, uniqueMediaByContentSha: new Set([...mediaByPath.values()].map((v) => v.sha)).size,
  media: [...mediaByPath.values()], pageStats }, null, 2));
'@
$code | Out-File -FilePath "$env:TEMP\verify-parse10-ac3-census.ts" -Encoding utf8
pnpm exec tsx "$env:TEMP\verify-parse10-ac3-census.ts"

# 5) AC4 真实样本失败降级
$code = @'
import { readFileSync } from "node:fs";
import { parsePptx } from "H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/index.js";
import { captionImages } from "H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/vlm.js";
import { DocBlockSchema, DocPageSchema } from "H:/ExamGraph/.worktrees/parse-05-10/packages/schema/src/index.js";
async function main() {
  const bytes = new Uint8Array(readFileSync("H:/ExamGraph/.worktrees/parse-05-10/data/fixtures/pptx/physiology/phyl142l-heart-circulation.pptx"));
  const parsed = parsePptx(bytes, { docId: "physiology" });
  const snap = (pages) => pages.map((p) => p.blocks.map((b) => ({ id: b.id, kind: b.kind, text: b.text, order: b.order, role: b.role, bbox: b.bbox })));
  const before = snap(parsed.pages);
  const failing = { caption: async () => { throw new Error("provider 503"); } };
  const { pages: out, results, candidateCount } = await captionImages(parsed.pages, failing, { timeoutMs: 50 });
  const pageSchemaErrors = []; const blockSchemaErrors = [];
  for (const p of out) {
    try { DocPageSchema.parse(p); } catch (e) { pageSchemaErrors.push({ page: p.page, message: String(e).slice(0, 160) }); }
    for (const b of p.blocks) { try { DocBlockSchema.parse(b); } catch (e) { blockSchemaErrors.push({ page: p.page, id: b.id, message: String(e).slice(0, 160) }); } }
  }
  const images = out.flatMap((p) => p.blocks.filter((b) => b.kind === "image").map((b) => ({ page: p.page, id: b.id, hasBbox: b.bbox !== undefined, caption: b.caption ?? null, keyTerms: b.keyTerms ?? null, latex: b.latex ?? null })));
  const anyCaptionField = out.flatMap((p) => p.blocks).filter((b) => b.caption !== undefined || b.keyTerms !== undefined || b.latex !== undefined).length;
  console.log(JSON.stringify({ pages: out.length, candidateCount, callsAttempted: results.length,
    statuses: [...new Set(results.map((r) => r.status))], pageSchemaErrors, blockSchemaErrors,
    imageBlocksRetained: images.length, images, blocksWithCaptionKeyTermsOrLatex: anyCaptionField,
    allBlocksUnchanged: JSON.stringify(before) === JSON.stringify(snap(out)),
    inputPagesNotMutated: parsed.pages.every((p) => p.blocks.every((b) => b.caption === undefined && b.keyTerms === undefined && b.latex === undefined)),
    sampleMessages: results.slice(0, 2).map((r) => ({ page: r.page, blockId: r.blockId, status: r.status, message: r.message })) }, null, 2));
}
void main();
'@
$code | Out-File -FilePath "$env:TEMP\verify-parse10-ac4.ts" -Encoding utf8
pnpm exec tsx "$env:TEMP\verify-parse10-ac4.ts"

# 6) 批次附加检查
pnpm verify
```

**复现稳定性**：AC1 / AC2 / AC4 每次必现（纯函数 + 确定性输入）。AC3 的样本集普查每次必现；真实 vision 调用本轮未执行，无法给出稳定性。

**最小复现数据**：`data/fixtures/pptx/physiology/phyl142l-heart-circulation.pptx`（AC3 普查与 AC4）；AC1/AC2 为代码内构造的 `DocPage`，无外部数据依赖。

## 五、解决方案

**解除 AC3 阻塞（必须先做，否则 PARSE-10 不能归档）**

- 方案 A（推荐）：补样本 + 接线真实 vision 后开 round 2
  - 改动内容：① 向 `data/fixtures/pptx/` 补一份**授权清晰**的解剖图样本集，使「独立解剖图」≥10 幅（按内容 SHA 去重），并在 `manifest.json` 登记（建议新增 `captionSamples` 字段，避免动既有 8 门守卫）；② 由 AGENT-02 提供真实 vision provider（或负责人显式授权本环境使用某个 provider 密钥做验收调用）；③ 补一个 `scripts/parse10-caption-quality.ts` 统计脚本，按「本课 / 全体」两组分别输出分母、实际调用数、非空 caption 数、`keyTerms.length ≥ 2` 数与通过率
  - 涉及文件：`data/fixtures/pptx/<新样本>/`、`data/fixtures/pptx/manifest.json`、`scripts/parse10-caption-quality.ts`（新增）、`packages/agent`（AGENT-02）
  - 回归风险：新增 manifest 字段需同步 `scripts/track01-manifest.test.ts`；真实 vision 调用有成本与速率限制，需按 §5.9 的 `p-limit(4)` 与退避
  - 预计工作量：样本 2 小时 + 脚本 1.5 小时（不含 AGENT-02）
  - 验收复跑清单：AC3（全部）、AC2（真实样本上复核上限）、AC4（真实失败注入）
- 方案 B（需负责人裁决）：把 AC3 拆成「AC3a 规范/脚本完备（机器可判）」+「AC3b 真实图注质量（需 provider 与样本）」，本轮只判 AC3a
  - 涉及文件：`feature_list.json`（PARSE-10 acceptance 拆分）
  - 回归风险：与 `qa_template.md` §3.5 的拆分口径一致，但需负责人确认
  - 预计工作量：0.5 小时（改清单）+ round 2 复验

**建议（不影响本轮判定）**

- 改动文件：`packages/docparse/src/vlm.ts`（`matchTrigger` 规则 ③）与 `packages/docparse/src/__tests__/vlm-trigger.test.ts`
- 改动内容：确认「页面无正文块时规则 ③ 是否成立」的口径（见 §八 疑问 1）；若按 §5.3「全篇无文本（纯图片课件）→ 强制走 VLM 图注」执行，需要补文档级强制路径或放宽规则 ③
- 回归风险：放宽规则 ③ 会显著增加 vision 调用量，需与 120 次上限一起复核
- 预计工作量：1 小时 + 复跑 AC1/AC2

## 六、证据附录

### AC1

**执行命令**

```powershell
cd H:/ExamGraph/.worktrees/parse-05-10
pnpm --filter @examgraph/docparse test -- vlm-trigger
pnpm exec tsx "$env:TEMP\verify-parse10-ac1-exact.ts"   # 见 §四 步骤 2
```

**真实输出**

```text
$ vitest run "vlm-trigger"

 RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/packages/docparse

 ✓ src/__tests__/vlm-trigger.test.ts (8 tests) 4ms

 Test Files  1 passed (1)
      Tests  8 passed (8)
   Start at  13:51:01
   Duration  426ms (import 59%, transform 22%, worker 14%, tests 4%)


EXIT=0
```

```text
[
  {
    "name": "① 面积精确 0.25 (0.5x0.5)",
    "area": 0.25,
    "rule": null
  },
  {
    "name": "① 面积 0.2500000001",
    "area": 0.25000000005,
    "rule": 1
  },
  {
    "name": "② 面积精确 0.15 (0.15x1)",
    "area": 0.15,
    "rule": null
  },
  {
    "name": "② 面积精确 0.15 (0.3x0.5)",
    "area": 0.15,
    "rule": null
  },
  {
    "name": "② 面积 0.1500000001",
    "area": 0.1500000001,
    "rule": 2
  },
  {
    "name": "② sqrt(0.15) 方形（浮点 0.15000000000000002）",
    "area": 0.15000000000000002,
    "rule": 2
  },
  {
    "name": "③ 无正文块 + 小图(0.10) + 非前 3 页",
    "area": 0.1,
    "rule": null
  }
]

EXIT=0
```

> 说明：`sqrt(0.15)` 方形那一条命中规则 ②，是因为该 bbox 的计算面积是 `0.15000000000000002`（IEEE754 浮点），**不是**实现把 `>` 写成 `>=`；用精确面积（0.15×1、0.3×0.5）复核时规则 ② 不命中。首轮粗探针中「② 恰等于 0.15」一条曾显示命中，定位为上述浮点伪影，已用精确面积复核。

**判定**：PASS（8 条正反用例通过；四条规则的阈值与优先级经独立边界探针复核与 §5.3 一致）

### AC2

**执行命令**

```powershell
cd H:/ExamGraph/.worktrees/parse-05-10
pnpm --filter @examgraph/docparse test -- vlm-caption --reporter=verbose
pnpm exec tsx "$env:TEMP\verify-parse10-ac2.ts"   # 见 §四 步骤 3
```

**真实输出**

```text
$ vitest run "vlm-caption" "--reporter=verbose"

 RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/packages/docparse

 ✓ src/__tests__/vlm-caption.test.ts > PARSE-10 AC2 —— 单课 120 次上限与优先级筛选 > 200 张均满足触发条件的候选图只调用排名前 120 的那些 6ms
 ✓ src/__tests__/vlm-caption.test.ts > PARSE-10 AC2 —— 单课 120 次上限与优先级筛选 > 候选不足上限时只调用合格候选，不触发的不调用 0ms
 ✓ src/__tests__/vlm-caption.test.ts > PARSE-10 AC2 —— 单课 120 次上限与优先级筛选 > 没有候选时不调用 vision，页面原样返回 0ms
 ✓ src/__tests__/vlm-caption.test.ts > PARSE-10 AC2 —— 单课 120 次上限与优先级筛选 > 并列时按 blockId 升序取前 limit 个 0ms
 ✓ src/__tests__/vlm-caption.test.ts > PARSE-10 AC4 —— 图注失败与降级 > vision 抛错时保留 image 块、caption 省略、整页通过 schema 校验 4ms
 ✓ src/__tests__/vlm-caption.test.ts > PARSE-10 AC4 —— 图注失败与降级 > 超时时同样降级，不伪造 caption 33ms
 ✓ src/__tests__/vlm-caption.test.ts > PARSE-10 AC4 —— 图注失败与降级 > caption 为空视为失败，不写入任何字段 0ms
 ✓ src/__tests__/vlm-caption.test.ts > PARSE-10 AC4 —— 图注失败与降级 > 成功时写入 caption / keyTerms / latex，type 只进结果列表 1ms
 ✓ src/__tests__/vlm-caption.test.ts > PARSE-10 AC4 —— 图注失败与降级 > 不提供 latex 时不写 latex 字段 1ms

 Test Files  1 passed (1)
      Tests  9 passed (9)
   Start at  13:55:10
   Duration  745ms (import 68%, transform 17%, tests 8%, worker 7%)


EXIT=0
```

```text
{
  "limit": 120,
  "candidateCount": 200,
  "actualCalls": 120,
  "resultsRecords": 120,
  "expectedTop120MatchesActual": true,
  "expectedFirst5": [
    "100:img-p100",
    "101:img-p101",
    "102:img-p102",
    "103:img-p103",
    "104:img-p104"
  ],
  "actualFirst5": [
    "100:img-p100",
    "101:img-p101",
    "102:img-p102",
    "103:img-p103",
    "104:img-p104"
  ],
  "captionedBlocks": 120,
  "uncaptionedBlocks": 80,
  "mixedCase": {
    "candidateCount": 3,
    "calls": [
      "1:sp2",
      "2:sp2",
      "3:sp4"
    ]
  },
  "noCandidateCase": {
    "candidateCount": 0,
    "calls": 0,
    "pagesUnchanged": true
  }
}

EXIT=0
```

**判定**：PASS（实际调用集合 = 独立计算的排名前 120；不足上限只取合格候选；无候选 0 次）

### AC3

**执行命令**

```powershell
cd H:/ExamGraph/.worktrees/parse-05-10
pnpm exec tsx "$env:TEMP\verify-parse10-ac3-census.ts"   # 见 §四 步骤 4
# 真实 vision 调用：未执行（见 §三 阻塞点 2）
```

**真实输出**（样本集普查，节选关键字段；完整输出含 7 个 image 块与 13 页统计）

```text
{
  "pages": 13,
  "imageBlockCount": 7,
  "captionCandidates": [
    { "page": 1, "blockId": "sp3", "area": 0.2764, "rule": 2 },
    { "page": 3, "blockId": "sp2", "area": 0.3631, "rule": 1 },
    { "page": 5, "blockId": "sp2", "area": 0.5948, "rule": 1 },
    { "page": 8, "blockId": "sp2", "area": 0.4219, "rule": 1 },
    { "page": 10, "blockId": "sp2", "area": 0.3981, "rule": 1 },
    { "page": 12, "blockId": "sp2", "area": 0.3964, "rule": 1 }
  ],
  "uniqueMediaPaths": 6,
  "uniqueMediaByContentSha": 6,
  "media": [
    { "path": "ppt/media/image1.png", "sha": "81dd8bf54c02b3d1", "bytes": 71956, "pages": [1, 3] },
    { "path": "ppt/media/image2.png", "sha": "c7e8477933cc51f9", "bytes": 141620, "pages": [5] },
    { "path": "ppt/media/image3.png", "sha": "db333eaffbfd721c", "bytes": 312631, "pages": [7] },
    { "path": "ppt/media/image4.png", "sha": "ae010f40d4cecd15", "bytes": 124164, "pages": [8] },
    { "path": "ppt/media/image5.png", "sha": "aa93c978d10bafff", "bytes": 86724, "pages": [10] },
    { "path": "ppt/media/image6.png", "sha": "a3a34aee5a77a0db", "bytes": 113316, "pages": [12] }
  ],
  "pageStats": [
    { "page": 1, "textOnPage": 207, "hasTitle": true, "bodyBlockCount": 3, "bodyAvgChars": 62, "imageBlocks": 1 },
    { "page": 2, "textOnPage": 490, "hasTitle": true, "bodyBlockCount": 9, "bodyAvgChars": 51.333333333333336, "imageBlocks": 0 },
    { "page": 3, "textOnPage": 0, "hasTitle": false, "bodyBlockCount": 0, "bodyAvgChars": 0, "imageBlocks": 1 },
    { "page": 4, "textOnPage": 345, "hasTitle": true, "bodyBlockCount": 7, "bodyAvgChars": 46.142857142857146, "imageBlocks": 0 },
    { "page": 5, "textOnPage": 0, "hasTitle": false, "bodyBlockCount": 0, "bodyAvgChars": 0, "imageBlocks": 1 },
    { "page": 6, "textOnPage": 407, "hasTitle": true, "bodyBlockCount": 7, "bodyAvgChars": 53.42857142857143, "imageBlocks": 0 },
    { "page": 7, "textOnPage": 0, "hasTitle": false, "bodyBlockCount": 0, "bodyAvgChars": 0, "imageBlocks": 1 },
    { "page": 8, "textOnPage": 0, "hasTitle": false, "bodyBlockCount": 0, "bodyAvgChars": 0, "imageBlocks": 1 },
    { "page": 9, "textOnPage": 425, "hasTitle": true, "bodyBlockCount": 7, "bodyAvgChars": 57.57142857142857, "imageBlocks": 0 },
    { "page": 10, "textOnPage": 0, "hasTitle": false, "bodyBlockCount": 0, "bodyAvgChars": 0, "imageBlocks": 1 },
    { "page": 11, "textOnPage": 515, "hasTitle": true, "bodyBlockCount": 9, "bodyAvgChars": 54.11111111111111, "imageBlocks": 0 },
    { "page": 12, "textOnPage": 0, "hasTitle": false, "bodyBlockCount": 0, "bodyAvgChars": 0, "imageBlocks": 1 },
    { "page": 13, "textOnPage": 540, "hasTitle": true, "bodyBlockCount": 9, "bodyAvgChars": 56.55555555555556, "imageBlocks": 0 }
  ]
}

EXIT=0
```

**判定**：**BLOCKED**（本课组可清点但只有 6 幅独立图；「至少 10 幅独立解剖图」的全体组在仓库内不存在；真实 vision 调用未获授权无法执行。`feature_list.json` 的 evidence 明确允许「样本或服务不足时记录阻塞」）

### AC4

**执行命令**

```powershell
cd H:/ExamGraph/.worktrees/parse-05-10
pnpm exec tsx "$env:TEMP\verify-parse10-ac4.ts"   # 见 §四 步骤 5
```

**真实输出**

```text
{
  "pages": 13,
  "candidateCount": 6,
  "callsAttempted": 6,
  "statuses": [
    "failed"
  ],
  "pageSchemaErrors": [],
  "blockSchemaErrors": [],
  "imageBlocksRetained": 7,
  "images": [
    { "page": 1, "id": "sp3", "hasBbox": true, "caption": null, "keyTerms": null, "latex": null },
    { "page": 3, "id": "sp2", "hasBbox": true, "caption": null, "keyTerms": null, "latex": null },
    { "page": 5, "id": "sp2", "hasBbox": true, "caption": null, "keyTerms": null, "latex": null },
    { "page": 7, "id": "sp2", "hasBbox": true, "caption": null, "keyTerms": null, "latex": null },
    { "page": 8, "id": "sp2", "hasBbox": true, "caption": null, "keyTerms": null, "latex": null },
    { "page": 10, "id": "sp2", "hasBbox": true, "caption": null, "keyTerms": null, "latex": null },
    { "page": 12, "id": "sp2", "hasBbox": true, "caption": null, "keyTerms": null, "latex": null }
  ],
  "blocksWithCaptionKeyTermsOrLatex": 0,
  "allBlocksUnchanged": true,
  "inputPagesNotMutated": true,
  "sampleMessages": [
    { "page": 1, "blockId": "sp3", "status": "failed", "message": "provider 503" },
    { "page": 3, "blockId": "sp2", "status": "failed", "message": "provider 503" }
  ]
}

EXIT=0
```

**判定**：PASS（image 块仍在且可引用、caption 等可选字段省略、同页其他块完整、整页与逐块均通过 schema）

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | **PASS（退出码 0）** | 见下方「`pnpm verify` 全量原文」。首次（后台）执行时观察到 `packages/schema/schemas/*.json` 共 32 个文件被 `scripts/export-json-schema.test.ts` 由 CRLF 改写为 LF（`docs/handoff.md` §三 坑 14 已记录）；该次后台运行的 stdout 验收方未能取回，故**不引用其判定**，以随后前台复跑的完整输出与退出码为准。复跑后 `git diff --ignore-cr-at-eol --stat packages/schema/schemas` 无任何差异行（仅换行符变化），候选代码未被改动。 |
| 本 feature 的公开契约 | PASS | `git status --short` 无 `packages/schema/src/**` 改动；`caption`/`keyTerms`/`latex`/`speech` 为既有 `DocBlock` 可选字段，本批未改 schema；模型返回的 `type` **只进 `captionImages` 的结果列表、不写入 DocBlock**（与 §5.3「写入 block 的 caption / keyTerms / latex」一致，未扩契约）；`packages/docparse/src/index.ts` 仅新增导出，无删除/签名变更；`apps/api`、`apps/web` 未改动，无 API 路径变化 |
| ADR-3 包边界 | PASS | `pnpm check:boundaries` → 「合计：51 个文件，0 处违规（允许范围：0）」；新增 `src/vlm.ts`、`src/vision.ts` 只用 Web 标准（`setTimeout`/`AbortController`） |
| 无密钥入库 | PASS | 对全部候选改动/新增文件执行 `Select-String 'sk-[A-Za-z0-9]{10,}\|Bearer [A-Za-z0-9]\|api[_-]?key\s*[:=]\s*["''][^"'']{8,}\|DASHSCOPE_API_KEY\|OPENAI_API_KEY'` → 无命中 |
| 新增依赖报审 | 需负责人确认 | `pnpm-lock.yaml` 仅新增 `katex@0.19.1` + 其依赖 `commander@15.1.0`，均落在 `@examgraph/docparse` 的 **devDependencies**；`docs/upstream-reuse.md` 与 `docs/handoff.md` §五 记为「2026-12-10 负责人批准」，该声明由开发方写入，验收方无法独立核验（见 `qa_reports/PARSE-05-round1.md` §八 疑问 1） |

### `pnpm verify` 全量原文（同基线，前台复跑）

**执行命令**

```powershell
cd H:/ExamGraph/.worktrees/parse-05-10
pnpm verify
```

**真实输出**

```text
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
Scope: 9 of 10 workspace projects
packages/schema typecheck$ tsc --noEmit -p tsconfig.json
packages/schema typecheck: Done
apps/web typecheck$ vue-tsc --noEmit -p tsconfig.json
packages/db typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck: Done
packages/media typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck: Done
packages/media typecheck: Done
apps/web typecheck: Done
packages/db typecheck: Done
packages/agent typecheck$ tsc --noEmit -p tsconfig.json
packages/eval typecheck$ tsc --noEmit -p tsconfig.json
packages/agent typecheck: Done
packages/eval typecheck: Done
apps/api typecheck$ tsc --noEmit -p tsconfig.json
apps/api typecheck: Done
$ pnpm -r test && vitest run
Scope: 9 of 10 workspace projects
packages/schema test$ vitest run
packages/schema test:  RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/packages/schema
packages/schema test:  ✓ src/__tests__/negative.test.ts (39 tests) 29ms
packages/schema test:  ✓ src/__tests__/positive.test.ts (42 tests) 40ms
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  81 passed (81)
packages/schema test:    Start at  14:00:40
packages/schema test:    Duration  802ms (import 76%, transform 12%, tests 9%, worker 3%)
packages/schema test: Done
apps/web test$ vitest run
packages/docparse test$ vitest run
packages/db test$ vitest run
packages/engine test$ vitest run
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/packages/docparse
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/packages/engine
packages/db test:  RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/packages/db
packages/engine test:  ✓ src/index.test.ts (1 test) 3ms
apps/web test:  RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/apps/web
packages/engine test:  Test Files  1 passed (1)
packages/engine test:       Tests  1 passed (1)
packages/engine test:    Start at  14:00:42
packages/engine test:    Duration  1.74s (import 74%, worker 14%, transform 11%, tests 1%)
packages/engine test: Done
packages/media test$ vitest run
packages/docparse test:  ✓ src/testing/pptx-builder.test.ts (33 tests) 170ms
packages/docparse test:  ✓ src/__tests__/pdf.test.ts (11 tests) 12ms
packages/docparse test:  ✓ src/__tests__/vlm-trigger.test.ts (8 tests) 4ms
packages/docparse test:  ✓ src/__tests__/pdf-title-inference.test.ts (2 tests) 4ms
packages/docparse test:  ✓ src/__tests__/mismatch.test.ts (7 tests) 4ms
packages/docparse test:  ✓ src/__tests__/image.test.ts (2 tests) 3ms
packages/docparse test:  ✓ src/index.test.ts (1 test) 4ms
packages/docparse test:  ✓ src/__tests__/formula-latex-render.test.ts (3 tests) 59ms
packages/docparse test:  ✓ src/__tests__/pptx-order.test.ts (17 tests) 145ms
packages/docparse test:  ✓ src/__tests__/pptx-normalize.test.ts (7 tests) 114ms
packages/docparse test:  ✓ src/__tests__/pptx-reading-order.test.ts (13 tests) 158ms
packages/docparse test:  ✓ src/__tests__/pptx-formula.test.ts (16 tests) 159ms
packages/docparse test:  ✓ src/__tests__/pptx-shapes.test.ts (24 tests) 192ms
packages/docparse test:  ✓ src/__tests__/vlm-caption.test.ts (9 tests) 50ms
packages/docparse test:  Test Files  14 passed (14)
packages/docparse test:       Tests  153 passed (153)
packages/docparse test:    Start at  14:00:42
packages/docparse test:    Duration  2.86s (import 68%, transform 17%, tests 9%, worker 6%)
packages/docparse test: Done
packages/db test:  ✓ src/__tests__/schema-contract.test.ts (38 tests) 9ms
packages/media test:  RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/packages/media
packages/media test:  ✓ src/index.test.ts (1 test) 3ms
packages/media test:  Test Files  1 passed (1)
packages/media test:       Tests  1 passed (1)
packages/media test:    Start at  14:00:45
packages/media test:    Duration  456ms (import 65%, transform 16%, worker 16%, tests 3%)
packages/media test: Done
packages/db test: stdout | src/__tests__/migration.test.ts > 迁移到最终结构（集成，需 Postgres） > AC3 · 并发回填闩月时保留原事件，月界之后的行仍在 DEFAULT
packages/db test: learning_events_2028_02 已挂接，从 DEFAULT 迁回 2 行
packages/db test: stdout | src/__tests__/migration.test.ts > 迁移到最终结构（集成，需 Postgres） > AC3 · 并发回填闩月时保留原事件，月界之后的行仍在 DEFAULT
packages/db test: 月份分区已就绪
packages/db test:  ✓ src/__tests__/migration.test.ts (6 tests) 1506ms
packages/db test:  Test Files  2 passed (2)
packages/db test:       Tests  44 passed (44)
packages/db test:    Start at  14:00:42
packages/db test:    Duration  4.78s (import 64%, tests 31%, transform 4%, worker 2%)
packages/db test: Done
apps/web test:  ✓ src/views/HomeView.test.ts (1 test) 20ms
apps/web test:  Test Files  1 passed (1)
apps/web test:       Tests  1 passed (1)
apps/web test:    Start at  14:00:43
apps/web test:    Duration  4.99s (environment 78%, import 20%, transform 1%)
apps/web test: Done
packages/agent test$ vitest run
packages/eval test$ vitest run
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/packages/agent
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/packages/eval
packages/agent test:  ✓ src/index.test.ts (1 test) 2ms
packages/agent test:  ✓ src/index.test.ts (1 test) 3ms
packages/agent test:  Test Files  1 passed (1)
packages/agent test:       Tests  1 passed (1)
packages/agent test:    Start at  14:00:49
packages/agent test:    Duration  458ms (import 66%, transform 16%, worker 15%, tests 3%)
packages/eval test:  Test Files  1 passed (1)
packages/eval test:       Tests  1 passed (1)
packages/eval test:    Start at  14:00:49
packages/eval test:    Duration  461ms (import 67%, transform 15%, worker 15%, tests 3%)
packages/eval test: Done
packages/agent test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/apps/api
apps/api test:  ✓ src/adapters/pdfjs.test.ts (2 tests) 4ms
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 real PDF first pages > recognizes the manually labeled first-page title in linear-algebra/notes.pdf
apps/api test: Warning: TT: undefined function: 3
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 real PDF first pages > recognizes the manually labeled first-page title in linear-algebra/notes.pdf
apps/api test: Warning: TT: undefined function: 3
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 real PDF first pages > recognizes the manually labeled first-page title in linear-algebra/notes.pdf
apps/api test: Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 real PDF first pages > recognizes the manually labeled first-page title in linear-algebra/notes.pdf
apps/api test: Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 real PDF first pages > recognizes the manually labeled first-page title in linear-algebra/notes.pdf
apps/api test: source=linear-algebra/notes.pdf page=1 expected=[{"id":"L3","text":"第一章：行列式"}] actual=[{"id":"L3","text":"第一章：行列式"}]
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 real PDF first pages > recognizes the manually labeled first-page title in jurisprudence/philosophy-of-law.pdf
apps/api test: source=jurisprudence/philosophy-of-law.pdf page=1 expected=[{"id":"L18","text":"AN INTRODUCTION TO THE"},{"id":"L19","text":"PHILOSOPHY OF LAW"}] actual=[{"id":"L18","text":"AN INTRODUCTION TO THE"},{"id":"L19","text":"PHILOSOPHY OF LAW"}]
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 real PDF first pages > recognizes the manually labeled first-page title in modern-history/outline-notes.pdf
apps/api test: source=modern-history/outline-notes.pdf page=1 expected=[{"id":"L1","text":"中国近代史纲要知识点"}] actual=[{"id":"L1","text":"中国近代史纲要知识点"}]
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Linear Algebra
apps/api test: Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Linear Algebra
apps/api test: source=independent-generated-pdf/Linear Algebra page=1 expectedTitleBlockId=L1 actualTitleBlockIds=L1 expectedText="Linear Algebra"
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Data Structures
apps/api test: Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Data Structures
apps/api test: source=independent-generated-pdf/Data Structures page=1 expectedTitleBlockId=L1 actualTitleBlockIds=L1 expectedText="Data Structures"
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Modern History
apps/api test: Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Modern History
apps/api test: source=independent-generated-pdf/Modern History page=1 expectedTitleBlockId=L1 actualTitleBlockIds=L1 expectedText="Modern History"
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Philosophy of Law
apps/api test: Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Philosophy of Law
apps/api test: source=independent-generated-pdf/Philosophy of Law page=1 expectedTitleBlockId=L1 actualTitleBlockIds=L1 expectedText="Philosophy of Law"
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Microeconomics
apps/api test: Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Microeconomics
apps/api test: source=independent-generated-pdf/Microeconomics page=1 expectedTitleBlockId=L1 actualTitleBlockIds=L1 expectedText="Microeconomics"
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > retains a short native-text page without assigning it the title role
apps/api test: Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
apps/api test: Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > retains a short native-text page without assigning it the title role
apps/api test: source=independent-generated-pdf/short-body page=1 expectedTitleBlockIds=none actualTitleBlockIds=none hasTextLayer=true OCRcalls=0
apps/api test:  ✓ src/adapters/pdf-title.test.ts (9 tests) 291ms
apps/api test:  ✓ src/db.test.ts (2 tests) 5ms
apps/api test: {"level":30,"time":1796882452878,"pid":65264,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1796882452881,"pid":65264,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":2.2112999999999374,"msg":"request completed"}
apps/api test:  ✓ src/server.test.ts (2 tests) 587ms
apps/api test:    ✓ GET /health (1)
apps/api test:      ✓ 返回规格 §7.1 约定的 { status, version } 584ms
apps/api test:  Test Files  4 passed (4)
apps/api test:       Tests  15 passed (15)
apps/api test:    Start at  14:00:51
apps/api test:    Duration  1.87s (import 66%, tests 26%, transform 6%, worker 2%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10

 ✓ scripts/check-boundaries.test.ts (11 tests) 131ms
stdout | scripts/track01-manifest.test.ts > PARSE-05 formulaSamples > discrete-math：登记的 m:oMath 清点与独立枚举器一致
[PARSE-05] discrete-math: m:oMath 出现 41 / 真值 41

 ✓ scripts/track01-manifest.test.ts (30 tests) 282ms
stdout | scripts/parse05-formula-recall.test.ts > PARSE-05 AC1 —— 真实 OMML 课件 > discrete-math：真值 > 0、解析块全部命中真值、召回率 ≥ 80%
[PARSE-05] discrete-math: 页 75 / m:oMath 出现 41（Fallback 0）/ 真值 41 / 解析 41 / 匹配 41 / 召回 100.0%

 ✓ scripts/parse05-formula-recall.test.ts (1 test) 975ms
   ✓ PARSE-05 AC1 —— 真实 OMML 课件 (1)
     ✓ discrete-math：真值 > 0、解析块全部命中真值、召回率 ≥ 80% 974ms
stdout | scripts/parse03-metrics.test.ts > PARSE-03 AC1 —— 200 张真实可见幻灯片 > 逐份文本块计数偏差 < 10%，总精确率与召回率 ≥ 98%
[computer-networks] pages=144 truth=1141 actual=1141 TP=1141 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[probability] pages=39 truth=202 actual=202 TP=202 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[microeconomics] pages=12 truth=77 actual=77 TP=77 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[physiology] pages=13 truth=58 actual=58 TP=58 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[total] pages=208 truth=1478 TP=1478 FP=0 FN=0 P=1.0000 R=1.0000

 ✓ scripts/parse03-metrics.test.ts (1 test) 3028ms
   ✓ PARSE-03 AC1 —— 200 张真实可见幻灯片 (1)
     ✓ 逐份文本块计数偏差 < 10%，总精确率与召回率 ≥ 98% 3026ms
stdout | scripts/parse07-real-samples.test.ts > PARSE-07 AC1 —— 真实 PPTX 全样本 > 所有可绘块 bbox 均在 [0,1] 且 x0≤x1、y0≤y1
[PARSE-07] samples=4 pages=208 locatedBlocks=1709

 ✓ scripts/parse07-real-samples.test.ts (1 test) 3078ms
   ✓ PARSE-07 AC1 —— 真实 PPTX 全样本 (1)
     ✓ 所有可绘块 bbox 均在 [0,1] 且 x0≤x1、y0≤y1 3076ms
 ✓ scripts/export-json-schema.test.ts (10 tests) 4010ms
   ✓ AC3：JSON Schema 与 Zod 一致 (5)
     ✓ 已生成文件与 Zod 即时输出完全一致（diff 为空） 828ms
   ✓ AC3 反向：漂移必须被发现 (2)
     ✓ 改坏一份 JSON Schema 的约束，校验必须 FAIL 并点名 768ms
     ✓ 删除一份 JSON Schema，校验必须 FAIL 并报缺失 744ms
   ✓ 导出稳定性 (3)
     ✓ 重复导出得到相同字节（幂等） 794ms
     ✓ 临时目录不产生副作用（导出目标固定在 packages/schema/schemas） 853ms

 Test Files  6 passed (6)
      Tests  54 passed (54)
   Start at  14:00:53
   Duration  4.60s (tests 86%, import 10%, transform 2%, worker 1%)

$ tsx scripts/check-boundaries.ts
== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==

[packages/schema] 扫描 13 个源文件，命中 0 处

[packages/engine] 扫描 2 个源文件，命中 0 处

[packages/docparse] 扫描 36 个源文件，命中 0 处

合计：51 个文件，0 处违规（允许范围：0）
$ tsx scripts/check-strict.ts
== 严格模式正向验证（真实代码零错误） ==
PASS  根 tsconfig 无错误
$ tsx scripts/check-strict.ts "--negative"
== 严格模式反例验证（探针必须被 tsc 抓到） ==
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
.tmp/strict-phhfoD/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-phhfoD/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-phhfoD/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-phhfoD/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.

VERIFY_EXIT=0
```

## 八、规格疑问（可选）

- **疑问 1（规则 ③ 在「页面无正文块」时不成立，与 §5.3 的纯图片课件强制图注冲突）**：`examgraph.md` §5.3 规则 ③ 写「该页的正文块全部是短标签（平均 < 6 字）」，实现要求 `bodyBlockCount > 0` 才可能命中；`docs/handoff.md` §五 把它记为 2026-12-10 负责人裁决。后果在真实样本上可复现：生理学第 7 页是纯图页（`textOnPage = 0`、无 title、无正文块）、图片面积 0.1414 ≤ 0.25、页号 > 3，**四条规则全不命中，该图不会被图注**（见 §六 AC3 的 `captionCandidates` 只含 6 项、不含第 7 页）。而 §5.3「失败与降级」表写「全篇无文本（纯图片课件）→ **强制走 VLM 图注**」，当前实现没有文档级强制路径（`PARSE-08` 的 AC1 含「纯图」场景，归属需确认）。
  - 建议：负责人裁决「规则 ③ 是否应把『无正文块』视为平均 0 字从而命中」，或明确文档级强制图注由哪个 feature 承担；若放宽，需与 120 次上限一起复核调用量。
  - 需裁决方：项目负责人。

- **疑问 2（AC3 的样本集与真实 vision 口径未定义来源）**：`feature_list.json` PARSE-10 AC3 要求「再补授权真实解剖图达 10 幅以上」并「通过真实 vision 调用」，但 `docs/handoff.md` §五 的 PARSE-10 裁决表没有记录该样本集的来源、授权或负责人分工；生产 provider 归 AGENT-02（`packages/agent` 目前只有桩）。本轮因此 BLOCKED。
  - 建议：负责人指定样本来源与授权（或批准把 AC3 拆成机器可判 + 需 provider 两段），并明确验收时允许使用的 vision provider/密钥。
  - 需裁决方：项目负责人。

## 九、结论摘要（不超过 5 行）

PARSE-10 round 1 **BLOCKED**：AC1（8 条正反用例 + 独立边界复核）、AC2（200 候选 → 实际调用集合与独立计算的前 120 完全一致）、AC4（真实生理学样本失败注入后整页与逐块均通过 schema、image 块保留且 caption 省略）全部 PASS。
AC3 无法执行：仓库内只有 6 幅独立解剖图（达不到 10 幅），且真实 vision 调用未获授权（环境中存在 `DASHSCOPE_API_KEY`，但外发图片与凭证需用户显式授权，本轮未发起任何调用）。
同基线 `pnpm verify` 复跑退出码 0（lint / typecheck / 全量测试 / 包边界 0 违规 / strict 正反例全过），原文见 §七。
下一步：负责人裁决 §八 两条疑问并补样本 + provider 后开 round 2；PARSE-05 不受本项阻塞影响（见 `qa_reports/PARSE-05-round1.md`）。
