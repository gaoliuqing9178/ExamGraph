# 验收报告 · PARSE-04

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | PARSE-04 |
| feature_title | 抽取备注页（notesSlide）为 role=note 的块，并生成确定性抽取输入。 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-09 / T2**（`feature_list.json` 的 `day: "T2"`；本次验收命令实际执行于 2026-12-09 13:57–14:12） |
| 报告生成时间 | 2026-12-09 14:12 |
| 代码基线 | `0dd3454a4e18d63082d224fb9ff336ac8a01fad9`（HEAD）+ **未提交工作区变更**（与 `qa_reports/PARSE-03-round1.md` §七 相同基线；验收前后工作区清单一致）。 |
| 验收方 | qa-parse-03-04-round1（独立子代理，全新上下文，未参与实现） |
| 判定 | **FAIL**（AC1–AC3 均 PASS；因同一基线的 `pnpm verify` 未通过，按 `qa_template.md` §二「全部 AC 为 PASS 且附加检查全过 → PASS」不计 PASS） |

> 权限声明：本轮只读源码与规格，执行命令、构造只读探针（全部位于 `%TEMP%`），写入 `qa_reports/PARSE-04-round1.md`。未修改任何源码、测试断言、schema、夹具或规格文件。

## 二、验收结果

**总判定：`FAIL`**（自身 AC 全 PASS；共享基线的批次附加检查失败）

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | notes-heavy 三页逐页归属；真实课件 microeconomics 12/12、physiology 13/13 的备注原文与返回 note 块逐字符一致；计网 112 个、概率 3 个只有页码域/空正文的 notes 部件页均未产生伪备注。 |
| AC2 | PASS | Zod 5 条正反例全绿；`DocBlock.json` / `DocPage.json` 内联块 anyOf 的 const/enum/minimum 结构检查和 7 个正反例全符合；真实 25 个 note 块同时通过 Zod 与 JSON Schema。插入备注前后正文块 id/order 不变。 |
| AC3 | PASS | notes-heavy 生成 9 个片段（含 3 个 note 片段），每段带 `docId/page/blockId/kind/role`；`renderExtractionInput` 原文含页码与块引用；无备注对照 `blocks: []`、片段 `[]`、渲染 `""`。 |

## 三、通过 / 失败原因

### AC1 通过

- **期望**：含有效备注正文的可见页 100% 收录，文本正确归属原页；无备注页不得有伪备注；区分页码占位符。
- **实际**：
  - 合成夹具：`notes-heavy` 三页备注逐页归属，`role=note`、`order=-1`（定向用例 4 条全绿）。
  - 真实课件：microeconomics 12 个有正文备注页 → 12 个 note 块，正文不一致 0；physiology 13 → 13，正文不一致 0；逐页用独立 XML 枚举（不复用解析器）比对，逐字符相等（见 §六 AC1）。
  - 只有页码/空正文的 notes 部件：computer-networks 112 页、probability 3 页均 **0 个 note 块、0 个伪备注**。抽查 `probability` 第 11 页备注 XML，`a:t` 仅来自 `<a:fld … type="slidenum"><a:t>&lt;number&gt;</a:t></a:fld>`；解析器按“只取 `a:p/a:r/a:t`”忽略域内容，未误收为备注正文。
  - 无备注对照（`empty-slide`）：不产生 note 块（定向用例通过）。
- **备注 bbox 零几何**：按 D2 未裁决口径，`{x0:0,y0:0,x1:0,y1:0}` 属已记录占位，不作为失败依据。

### AC2 通过

- **期望**：真实备注分别通过 Zod 与 `DocBlock.json`、`DocPage.json` 内联块；`kind=role=note` 且 `order=-1` 通过；仅一个标记 note、正文用 `-1`、备注用非负数、任何块用 `-2` 均拒绝；添加备注前后正文 ID 不变。
- **实际**：Zod 5 条用例全绿；`scripts/export-json-schema.test.ts` 的 D1 结构检查通过；验收方用只读递归校验器对两份 JSON Schema 跑 7 个正反例，结果与 Zod 完全一致；真实 micro/physio 共 25 个 note 块与 25 个页面同时通过两套契约（§六 AC2）。插入备注前后正文块 id/order 不变（定向用例）。
- **口径说明**：「正文阅读序列不含备注」由 `order=-1` + 消费方过滤实现；真正的阅读顺序连续编号属 PARSE-06。本 AC 只验证可回查与正反例，符合 `feature_list.json` 的 check。

### AC3 通过

- **期望**：从 notes-heavy 已知备注对实际解析结果调用确定性拼接函数，正文与备注片段、页/块引用逐项匹配；无备注页作对照。
- **实际**：9 个片段，3 个 note 片段 blockId 为 `note!sp2`，文本与夹具源码备注一致；渲染字符串头行为 `[doc=notes-heavy page=N block=… kind=note role=note]`；无备注页输出 `[]`/`""`（§六 AC3）。

### 总判定为 FAIL 的原因（批次附加检查）

- **期望**：同一基线 `pnpm verify` 退出码 0。
- **实际**：2026-12-09 14:04:28–14:05:04 的 `pnpm verify` 在 test 阶段失败，退出码 1；失败项不是本 feature 的用例，而是 PARSE-03 的 `scripts/parse03-metrics.test.ts` 超时（`TestTimeoutError: Test timed out in 5000ms`）。完整原文与本 feature 的相关阶段见 `qa_reports/PARSE-03-round1.md` §七（含 lint/typecheck/各 workspace 测试汇总）；日志路径 `C:\Users\lx8nb\AppData\Local\Temp\examgraph-verify-clean.log`。
- **定位**：`scripts/parse03-metrics.test.ts:64` 缺显式超时，属 PARSE-03 交付范围；PARSE-04 自身未发现失败项。按模板“附加检查全过才 PASS”的硬规则，本轮不能判 PASS，需在 PARSE-03 修复后按同一基线复验本 feature。

### 非阻塞但应修正的测试规范偏差

- **备注断言为手抄，违反 AGENTS §9 已裁决口径**：`packages/docparse/src/__tests__/pptx-shapes.test.ts` 第 271–275 行与第 347–353 行把 `notes-heavy` 的三条备注字符串硬编码进断言；AGENTS §9 明确「备注页测试断言：从夹具源码自动提取期望字符，不手抄」。当前字面值与 `fixtures.ts` 一致，用例能发现脱节（改夹具会红），故不构成行为性 FAIL；但应改为从 `notesHeavySpec.slides[].notes` 派生，避免人工维护。
- **工装夹具不同步 / 锁文件**：与 PARSE-03 同一发现——`pptx-builder.ts` 已改而 `data/fixtures/pptx/*.pptx` 未重跑 `fixtures:build`；另有 `data/fixtures/pptx/computer-networks/~$01-overview.pptx` 锁文件。详见 `qa_reports/PARSE-03-round1.md` §三。

## 四、复现步骤

> 环境：Windows 11 / PowerShell 7 / Node 22 / pnpm 11。命令默认在 `H:\ExamGraph` 执行。

```powershell
cd H:\ExamGraph

# 1) 本批共同基线全量检查（当前会因 PARSE-03 守卫超时退出 1）
pnpm verify

# 2) AC1 的合成夹具用例
cd H:\ExamGraph\packages\docparse
pnpm exec vitest run src/__tests__/pptx-shapes.test.ts -t "PARSE-04 AC1" --reporter=verbose

# 3) AC2 的 Zod 正反例与 JSON Schema 导出约束
cd H:\ExamGraph\packages\schema
pnpm exec vitest run src/__tests__/negative.test.ts -t "D1" --reporter=verbose
cd H:\ExamGraph
pnpm exec vitest run scripts/export-json-schema.test.ts -t "D1" --reporter=verbose

# 4) AC2 的 JSON Schema 实例级正反例 + 真实备注块（只读探针）
pnpm exec tsx "$env:TEMP\check-d1-contract.ts"

# 5) AC3 的抽取输入用例与真实输出
cd H:\ExamGraph\packages\docparse
pnpm exec vitest run src/__tests__/pptx-shapes.test.ts -t "PARSE-04 AC3" --reporter=verbose
cd H:\ExamGraph
pnpm exec tsx "$env:TEMP\ac3-parse04-extraction.ts"

# 6) AC1 的真实课件备注逐页核对（只读探针）
pnpm exec tsx "$env:TEMP\ac1-parse04-notes.ts"
```

**复现稳定性**：AC1–AC3 每次必现（已各运行 1 次定向用例 + 1 次全量 docparse 测试）。`pnpm verify` 的失败为间歇性，见 PARSE-03 §四。

**最小复现数据**：

- `data/fixtures/pptx/microeconomics/friberg-supply-and-demand.pptx`（12 页备注）
- `data/fixtures/pptx/physiology/phyl142l-heart-circulation.pptx`（13 页备注）
- `data/fixtures/pptx/computer-networks/01-overview.pptx`（112 个只有页码域的 notes 部件）
- `data/fixtures/pptx/probability/lecture-1-4-classical-model.pptx`（3 个 `<number>` 域 notes 部件）
- 合成夹具：`packages/docparse/src/testing/fixtures.ts` 的 `notesHeavySpec` / `emptySlideSpec`

## 五、解决方案

**本 feature 无行为修复需求。** 需要：

1. 先按 `qa_reports/PARSE-03-round1.md` §五 修复 `scripts/parse03-metrics.test.ts` 的超时，使 `pnpm verify` 退出码 0。
2. 在同一基线复跑本报告 AC1–AC3 与 `pnpm verify`，确认批次附加检查通过后归档。

**建议同时修正（非 AC 阻塞）**

- 改动文件：`packages/docparse/src/__tests__/pptx-shapes.test.ts`
- 改动内容：把 `const expected = [...]` 与 AC3 中的备注字面值改为从夹具源派生，例如
  ```ts
  const expected = notesHeavySpec.slides.map((s) => s.notes ?? '');
  ```
  并让 AC3 的期望文本取 `notesHeavySpec.slides[0]?.notes`。回归风险：无（断言语义不变，仅去手抄）。
- 提交前执行 `pnpm fixtures:build` 并删除 `~$01-overview.pptx`（详见 PARSE-03 §五 方案 C）。

**验收复跑清单（PARSE-03 修复后）**

- PARSE-04 AC1、AC2、AC3
- `pnpm verify`（批次附加检查）

## 六、证据附录

### AC1

**执行命令 1（合成夹具）**

```powershell
cd H:\ExamGraph\packages\docparse; pnpm exec vitest run src/__tests__/pptx-shapes.test.ts -t "PARSE-04 AC1" --reporter=verbose
```

**真实输出 1**

```text
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC1 —— 文本形状与基础坐标 > 标题与正文各自成块，id 来自 cNvPr，按段落合并
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC1 —— 文本形状与基础坐标 > bbox 用 sldSz 归一化到 0~1
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC1 —— 文本形状与基础坐标 > 占位符没有自带 xfrm 时继承版式几何
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC1 —— 备注收录与归属 > notes-heavy 三页备注逐页归属原页 59ms
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC1 —— 备注收录与归属 > 无备注页不产生伪备注 6ms
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC1 —— 备注收录与归属 > 备注页只有页码占位符时不当作备注正文 9ms
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC1 —— 备注收录与归属 > 备注原文保真：引号与 XML 实体解码后不变 10ms
 Test Files  1 passed (1)
      Tests  4 passed | 20 skipped (24)
   Duration  1.41s (import 66%, transform 16%, tests 13%, worker 4%)
```

**执行命令 2（真实课件逐页核对，独立 XML 枚举，只读）**

```powershell
cd H:\ExamGraph; pnpm exec tsx "$env:TEMP\ac1-parse04-notes.ts"
```

脚本核心（保存为临时文件复跑）：

```ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { XMLParser } from 'fast-xml-parser';
import { unzipSync, strFromU8 } from 'fflate';
import { parsePptx } from 'H:/ExamGraph/packages/docparse/src/index.ts';

const FIX = 'H:/ExamGraph/data/fixtures/pptx';
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', parseTagValue: false, parseAttributeValue: false, trimValues: false });
const asArr = (v: any): any[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const ch = (n: any, k: string): any => (n && typeof n === 'object' ? n[k] : undefined);
const kid = (n: any, ...ks: string[]): any => ks.reduce((c, k) => ch(c, k), n);
const resolve = (base: string, t: string): string => {
  const raw = t.startsWith('/') ? t.slice(1) : `${base}/${t}`;
  const out: string[] = [];
  for (const seg of raw.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') { out.pop(); continue; }
    out.push(seg);
  }
  return out.join('/');
};
function rawNoteText(zip: Record<string, Uint8Array>, slidePath: string): { hasPart: boolean; text: string } {
  const dir = slidePath.slice(0, slidePath.lastIndexOf('/'));
  const relsPath = `${dir}/_rels/${slidePath.slice(slidePath.lastIndexOf('/') + 1)}.rels`;
  const rels = zip[relsPath] === undefined ? undefined : parser.parse(strFromU8(zip[relsPath]!)) as any;
  const rel = asArr(kid(rels, 'Relationships', 'Relationship')).find((r: any) => (r?.['@_Type'] ?? '').endsWith('/notesSlide'));
  if (rel === undefined) return { hasPart: false, text: '' };
  const data = zip[resolve(dir, rel['@_Target'])];
  if (data === undefined) return { hasPart: true, text: '' };
  const tree = kid(parser.parse(strFromU8(data)), 'p:notes', 'p:cSld', 'p:spTree');
  const texts: string[] = [];
  for (const sp of asArr(ch(tree, 'p:sp'))) {
    const t = asArr(kid(sp, 'p:txBody', 'a:p'))
      .map((para: any) => asArr(ch(para, 'a:r')).map((r: any) => (typeof kid(r, 'a:t') === 'string' ? kid(r, 'a:t') : '')).join(''))
      .join('\n');
    if (t.trim() !== '') texts.push(t);
  }
  return { hasPart: true, text: texts.join('\n') };
}

for (const file of [
  'microeconomics/friberg-supply-and-demand.pptx',
  'physiology/phyl142l-heart-circulation.pptx',
  'computer-networks/01-overview.pptx',
  'probability/lecture-1-4-classical-model.pptx',
]) {
  const bytes = new Uint8Array(readFileSync(join(FIX, file)));
  const zip = unzipSync(bytes);
  const parsed = parsePptx(bytes, { docId: 'd1' });
  let expecting = 0, caught = 0, mismatched = 0, falseNotes = 0;
  const partNoText: number[] = [];
  const shown: string[] = [];
  for (const slide of parsed.order.slides) {
    const raw = rawNoteText(zip, slide.path);
    const page = parsed.pages.find((p) => p.page === slide.position)!;
    const note = page.blocks.find((b) => b.kind === 'note');
    if (raw.text.trim() !== '') expecting += 1;
    if (note !== undefined) caught += 1;
    if (note !== undefined && note.text !== raw.text) mismatched += 1;
    if (note !== undefined && raw.text.trim() === '') falseNotes += 1;
    if (raw.hasPart && raw.text.trim() === '') partNoText.push(slide.position);
    if (raw.text.trim() !== '' && note !== undefined && shown.length < 3) {
      shown.push(
        `  page ${slide.position}: noteId=${note.id} kind=${note.kind} role=${note.role} order=${note.order}\n` +
          `    raw =${JSON.stringify(raw.text)}\n    got =${JSON.stringify(note.text)}`,
      );
    }
  }
  console.log(`${file}: 有正文备注页=${expecting} 产出note块=${caught} 正文不一致=${mismatched} 伪备注=${falseNotes} 只有页码/空正文的notes部件页=${partNoText.length}（例：${partNoText.slice(0, 5).join(',')}…）`);
  for (const s of shown) console.log(s);
}
```

**真实输出 2**

```text
microeconomics/friberg-supply-and-demand.pptx: 有正文备注页=12 产出note块=12 正文不一致=0 伪备注=0 只有页码/空正文的notes部件页=0
  page 1: noteId=note!sp3 kind=note role=note order=-1
    raw ="Have learners use Figure 2.2 to read how much buyers would want at two prices, holding other determinants fixed. This diagram models willingness to buy in a strawberry market.\n\nFigure 2.2 (p. 11). Richard Friberg, Microeconomics: An Open Introduction, Chapter 2, Routledge. © 2026 Richard Friberg. https://doi.org/10.4324/9781003623854-2\nCC BY 4.0. https://creativecommons.org/licenses/by/4.0/\nExamGraph cropped the original figures and added the captions, explanations and speaker notes."
    got ="Have learners use Figure 2.2 to read how much buyers would want at two prices, holding other determinants fixed. This diagram models willingness to buy in a strawberry market.\n\nFigure 2.2 (p. 11). Richard Friberg, Microeconomics: An Open Introduction, Chapter 2, Routledge. © 2026 Richard Friberg. https://doi.org/10.4324/9781003623854-2\nCC BY 4.0. https://creativecommons.org/licenses/by/4.0/\nExamGraph cropped the original figures and added the captions, explanations and speaker notes."
  page 2: noteId=note!sp3 kind=note role=note order=-1
    raw ="Trace the two points along the same curve. The price of the good itself changes. Hold income, tastes and the prices of related goods fixed.\n\nFigure 2.3 (p. 12). Richard Friberg, Microeconomics: An Open Introduction, Chapter 2, Routledge. © 2026 Richard Friberg. https://doi.org/10.4324/9781003623854-2\nCC BY 4.0. https://creativecommons.org/licenses/by/4.0/\nExamGraph cropped the original figures and added the captions, explanations and speaker notes."
    got ="Trace the two points along the same curve. The price of the good itself changes. Hold income, tastes and the prices of related goods fixed.\n\nFigure 2.3 (p. 12). Richard Friberg, Microeconomics: An Open Introduction, Chapter 2, Routledge. © 2026 Richard Friberg. https://doi.org/10.4324/9781003623854-2\nCC BY 4.0. https://creativecommons.org/licenses/by/4.0/\nExamGraph cropped the original figures and added the captions, explanations and speaker notes."
  page 3: noteId=note!sp3 kind=note role=note order=-1
    raw ="Trace a horizontal line across the two curves in each panel. Which curve has the larger quantity at the same price? Inferior describes the response to income.\n\nFigure 2.4 (p. 13), Figure 2.5 (p. 13). Richard Friberg, Microeconomics: An Open Introduction, Chapter 2, Routledge. © 2026 Richard Friberg. https://doi.org/10.4324/9781003623854-2\nCC BY 4.0. https://creativecommons.org/licenses/by/4.0/\nExamGraph cropped the original figures and added the captions, explanations and speaker notes."
    got ="Trace a horizontal line across the two curves in each panel. Which curve has the larger quantity at the same price? Inferior describes the response to income.\n\nFigure 2.4 (p. 13), Figure 2.5 (p. 13). Richard Friberg, Microeconomics: An Open Introduction, Chapter 2, Routledge. © 2026 Richard Friberg. https://doi.org/10.4324/9781003623854-2\nCC BY 4.0. https://creativecommons.org/licenses/by/4.0/\nExamGraph cropped the original figures and added the captions, explanations and speaker notes."
physiology/phyl142l-heart-circulation.pptx: 有正文备注页=13 产出note块=13 正文不一致=0 伪备注=0 只有页码/空正文的notes部件页=0
  page 1: noteId=note!sp3 kind=note role=note order=-1
    raw ="Use the text slides to review normal structure and function. On each image-only plate, name the structures or describe the process before opening the notes. This is an independent ExamGraph adaptation of the open course material, not an original school presentation.\nCourse source: Anatomy and Physiology 2 Lab Manual, Chapter 3, © 2019 Sheryl Shook. Heart Structures List, Circulatory System Structures List and PHYL 142L Study Guide: Marissa Sumida. CC BY 4.0. https://pressbooks.oer.hawaii.edu/anatomyandphysiology2lab/chapter/chapter-3-cardiovascular-anatomy/ https://pressbooks.oer.hawaii.edu/anatomyandphysiology2lab/front-matter/phyl-142l-study-guide/\nImage: External heart and great vessels. Servier Medical Art. Source: https://smart.servier.com/smart_image/heart/ License: https://creativecommons.org/licenses/by/4.0/ Original PNG, scaled to fit without cropping or recoloring."
    got ="Use the text slides to review normal structure and function. On each image-only plate, name the structures or describe the process before opening the notes. This is an independent ExamGraph adaptation of the open course material, not an original school presentation.\nCourse source: Anatomy and Physiology 2 Lab Manual, Chapter 3, © 2019 Sheryl Shook. Heart Structures List, Circulatory System Structures List and PHYL 142L Study Guide: Marissa Sumida. CC BY 4.0. https://pressbooks.oer.hawaii.edu/anatomyandphysiology2lab/chapter/chapter-3-cardiovascular-anatomy/ https://pressbooks.oer.hawaii.edu/anatomyandphysiology2lab/front-matter/phyl-142l-study-guide/\nImage: External heart and great vessels. Servier Medical Art. Source: https://smart.servier.com/smart_image/heart/ License: https://creativecommons.org/licenses/by/4.0/ Original PNG, scaled to fit without cropping or recoloring."
  page 2: noteId=note!sp3 kind=note role=note order=-1
    raw ="In an anterior view, the subject’s right is on the viewer’s left. Recall the names of the two atrioventricular valves and the two semilunar valves.\nCourse source: Anatomy and Physiology 2 Lab Manual, Chapter 3, © 2019 Sheryl Shook. Heart Structures List, Circulatory System Structures List and PHYL 142L Study Guide: Marissa Sumida. CC BY 4.0. https://pressbooks.oer.hawaii.edu/anatomyandphysiology2lab/chapter/chapter-3-cardiovascular-anatomy/ https://pressbooks.oer.hawaii.edu/anatomyandphysiology2lab/front-matter/phyl-142l-study-guide/"
    got ="In an anterior view, the subject’s right is on the viewer’s left. Recall the names of the two atrioventricular valves and the two semilunar valves.\nCourse source: Anatomy and Physiology 2 Lab Manual, Chapter 3, © 2019 Sheryl Shook. Heart Structures List, Circulatory System Structures List and PHYL 142L Study Guide: Marissa Sumida. CC BY 4.0. https://pressbooks.oer.hawaii.edu/anatomyandphysiology2lab/chapter/chapter-3-cardiovascular-anatomy/ https://pressbooks.oer.hawaii.edu/anatomyandphysiology2lab/front-matter/phyl-142l-study-guide/"
  page 3: noteId=note!sp3 kind=note role=note order=-1
    raw ="Identify the aortic arch, pulmonary trunk, superior vena cava and apex. Which ventricle contributes most of the anterior surface? The right ventricle.\nImage: External heart and great vessels. Servier Medical Art. Source: https://smart.servier.com/smart_image/heart/ License: https://creativecommons.org/licenses/by/4.0/ Original PNG, scaled to fit without cropping or recoloring."
    got ="Identify the aortic arch, pulmonary trunk, superior vena cava and apex. Which ventricle contributes most of the anterior surface? The right ventricle.\nImage: External heart and great vessels. Servier Medical Art. Source: https://smart.servier.com/smart_image/heart/ License: https://creativecommons.org/licenses/by/4.0/ Original PNG, scaled to fit without cropping or recoloring."
computer-networks/01-overview.pptx: 有正文备注页=0 产出note块=0 正文不一致=0 伪备注=0 只有页码/空正文的notes部件页=112（例：1,13,18,19,22…）
probability/lecture-1-4-classical-model.pptx: 有正文备注页=0 产出note块=0 正文不一致=0 伪备注=0 只有页码/空正文的notes部件页=3（例：11,12,14…）
```

> 说明：`raw=` 由不经过解析器的独立 XML 枚举得到，`got=` 为 `parsePptx` 返回的 note 块原文；统计行 `正文不一致=0` 覆盖全部 25 个有正文备注页。

**页码占位符 XML 抽查（probability 第 11 页）**

```text
<p:sp><p:nvSpPr><p:cNvPr id="781" name="灯片编号占位符 3"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>…<p:txBody>…<a:p><a:pPr algn="r">…</a:pPr><a:fld id="{349B4D46-1BF3-4795-9D7F-5BBF3FC4A13E}" type="slidenum">…<a:t>&lt;number&gt;</a:t></a:fld><a:endParaRPr …/></a:p></p:txBody></p:sp>
```

该页的 `a:t` 只出现在 `slidenum` 域中；`p:ph` 只有 `sldImg` 与空的 `body`，因此返回 `note块=0` 是正确行为。

**判定**：PASS。

### AC2

**执行命令 1（Zod 正反例）**

```powershell
cd H:\ExamGraph\packages\schema; pnpm exec vitest run src/__tests__/negative.test.ts -t "D1" --reporter=verbose
```

**真实输出 1**

```text
 ✓ src/__tests__/negative.test.ts > D1：备注块的 kind/role/order 组合 > 合法的备注块通过 DocBlock 与 DocPage 9ms
 ✓ src/__tests__/negative.test.ts > D1：备注块的 kind/role/order 组合 > kind / role 只标一个 note 被拒 2ms
 ✓ src/__tests__/negative.test.ts > D1：备注块的 kind/role/order 组合 > 正文块用 order=-1 被拒 1ms
 ✓ src/__tests__/negative.test.ts > D1：备注块的 kind/role/order 组合 > 备注块用非负 order 被拒 1ms
 ✓ src/__tests__/negative.test.ts > D1：备注块的 kind/role/order 组合 > 任何块用 order=-2 被拒 1ms
 Test Files  1 passed (1)
      Tests  5 passed | 32 skipped (37)
   Duration  1.44s (import 78%, transform 15%, worker 5%, tests 2%)
```

**执行命令 2（JSON Schema 导出约束）**

```powershell
cd H:\ExamGraph; pnpm exec vitest run scripts/export-json-schema.test.ts -t "D1" --reporter=verbose
```

**真实输出 2**

```text
 ✓ scripts/export-json-schema.test.ts > AC3：JSON Schema 与 Zod 一致 > D1 备注顺序约束被导出为 DocBlock / DocPage 的 anyOf 6ms
 Test Files  1 passed (1)
      Tests  1 passed | 9 skipped (10)
   Duration  796ms (import 61%, worker 19%, transform 13%, tests 6%)
```

**执行命令 3（JSON Schema 实例级正反例 + 真实备注块，只读探针）**

```powershell
cd H:\ExamGraph; pnpm exec tsx "$env:TEMP\check-d1-contract.ts"
```

脚本核心（递归校验 `anyOf/type/const/enum/minimum/required/additionalProperties/items`，并对同一对象调用 Zod `safeParse`）：

```ts
import { readFileSync } from 'node:fs';
import { DocBlockSchema, DocPageSchema } from 'H:/ExamGraph/packages/schema/src/index.ts';
import { parsePptx } from 'H:/ExamGraph/packages/docparse/src/index.ts';

const docBlock = JSON.parse(readFileSync('H:/ExamGraph/packages/schema/schemas/DocBlock.json', 'utf8'));
const docPage = JSON.parse(readFileSync('H:/ExamGraph/packages/schema/schemas/DocPage.json', 'utf8'));
const docPageItem = docPage.properties.blocks.items;

function validate(schema: any, value: any, path = '$'): string[] {
  const errors: string[] = [];
  if (schema.anyOf !== undefined) {
    const branches = schema.anyOf.map((b: any, i: number) => validate(b, value, `${path}|anyOf[${i}]`));
    if (branches.every((e: string[]) => e.length > 0)) errors.push(`${path}: anyOf 无分支通过`);
    return errors;
  }
  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    const ok = types.some((t: string) =>
      t === 'object' ? typeof value === 'object' && value !== null && !Array.isArray(value)
      : t === 'array' ? Array.isArray(value)
      : t === 'integer' ? Number.isInteger(value)
      : t === 'number' ? typeof value === 'number'
      : t === 'string' ? typeof value === 'string'
      : t === 'boolean' ? typeof value === 'boolean' : false);
    if (!ok) errors.push(`${path}: 类型应为 ${types.join('|')}`);
  }
  if ('const' in schema && value !== schema.const) errors.push(`${path}: 应为常量 ${JSON.stringify(schema.const)}`);
  if (schema.enum !== undefined && !schema.enum.includes(value)) errors.push(`${path}: 不在 enum`);
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) errors.push(`${path}: < minimum`);
    if (schema.maximum !== undefined && value > schema.maximum) errors.push(`${path}: > maximum`);
  }
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    for (const req of schema.required ?? []) if (!(req in value)) errors.push(`${path}: 缺少 ${req}`);
    for (const [k, v] of Object.entries(value)) {
      if (schema.properties?.[k] !== undefined) errors.push(...validate(schema.properties[k], v, `${path}.${k}`));
      else if (schema.additionalProperties === false) errors.push(`${path}: 多余属性 ${k}`);
    }
  }
  if (Array.isArray(value) && schema.items !== undefined) value.forEach((v, i) => errors.push(...validate(schema.items, v, `${path}[${i}]`)));
  return errors;
}

const bbox = { x0: 0.1, y0: 0.1, x1: 0.5, y1: 0.2 };
const note = { id: 'note!sp3', kind: 'note', role: 'note', text: '口述重点', bbox, order: -1 };
const body = { id: 'sp2', kind: 'text', role: 'body', text: '正文', bbox, order: 0 };
const page = { docId: 'd1', page: 1, kind: 'pptx', width: 960, height: 540, hasTextLayer: true, blocks: [body, note] };
for (const [name, block, expectPass] of [
  ['note kind/role=note order=-1', note, true],
  ['note 块 role=body', { ...note, role: 'body' }, false],
  ['text 块 role=note', { ...note, kind: 'text' }, false],
  ['正文块 order=-1', { ...body, order: -1 }, false],
  ['备注块 order=0', { ...note, order: 0 }, false],
  ['备注块 order=3', { ...note, order: 3 }, false],
  ['任何块 order=-2', { ...body, order: -2 }, false],
] as const) {
  const jb = validate(docBlock, block).length === 0;
  const jp = validate(docPage, { ...page, blocks: [block] }).length === 0;
  const inline = validate(docPageItem, block).length === 0;
  const zb = DocBlockSchema.safeParse(block).success;
  const zp = DocPageSchema.safeParse({ ...page, blocks: [block] }).success;
  console.log(`${name}: expect=${expectPass ? 'PASS' : 'REJECT'} JsonDocBlock=${jb ? 'PASS' : 'REJECT'} JsonDocPage=${jp ? 'PASS' : 'REJECT'} inline=${inline ? 'PASS' : 'REJECT'} ZodDocBlock=${zb ? 'PASS' : 'REJECT'} ZodDocPage=${zp ? 'PASS' : 'REJECT'}`);
}

for (const [file, slug] of [
  ['microeconomics/friberg-supply-and-demand.pptx', 'micro'],
  ['physiology/phyl142l-heart-circulation.pptx', 'physio'],
] as const) {
  const parsed = parsePptx(new Uint8Array(readFileSync(`H:/ExamGraph/data/fixtures/pptx/${file}`)), { docId: slug });
  let notes = 0, zodBlock = 0, zodPage = 0, jsonBlock = 0, jsonPage = 0;
  for (const p of parsed.pages) {
    if (DocPageSchema.safeParse(p).success) zodPage += 1;
    if (validate(docPage, p).length === 0) jsonPage += 1;
    for (const b of p.blocks) {
      if (b.kind !== 'note') continue;
      notes += 1;
      if (DocBlockSchema.safeParse(b).success) zodBlock += 1;
      if (validate(docBlock, b).length === 0) jsonBlock += 1;
    }
  }
  console.log(`${file}: pages=${parsed.pages.length} ZodPageOK=${zodPage} JsonPageOK=${jsonPage} noteBlocks=${notes} ZodBlockOK=${zodBlock} JsonBlockOK=${jsonBlock}`);
}
```

**真实输出 3**

```text
=== JSON Schema (DocBlock.json / DocPage.json inline) 正反例 ===
note kind/role=note order=-1: expect=PASS JsonDocBlock=PASS JsonDocPage=PASS inline=PASS ZodDocBlock=PASS ZodDocPage=PASS
note 块 role=body: expect=REJECT JsonDocBlock=REJECT JsonDocPage=REJECT inline=REJECT ZodDocBlock=REJECT ZodDocPage=REJECT
text 块 role=note: expect=REJECT JsonDocBlock=REJECT JsonDocPage=REJECT inline=REJECT ZodDocBlock=REJECT ZodDocPage=REJECT
正文块 order=-1: expect=REJECT JsonDocBlock=REJECT JsonDocPage=REJECT inline=REJECT ZodDocBlock=REJECT ZodDocPage=REJECT
备注块 order=0: expect=REJECT JsonDocBlock=REJECT JsonDocPage=REJECT inline=REJECT ZodDocBlock=REJECT ZodDocPage=REJECT
备注块 order=3: expect=REJECT JsonDocBlock=REJECT JsonDocPage=REJECT inline=REJECT ZodDocBlock=REJECT ZodDocPage=REJECT
任何块 order=-2: expect=REJECT JsonDocBlock=REJECT JsonDocPage=REJECT inline=REJECT ZodDocBlock=REJECT ZodDocPage=REJECT

=== 真实样本备注块通过两套契约 ===
microeconomics/friberg-supply-and-demand.pptx: pages=12 ZodPageOK=12 JsonPageOK=12 noteBlocks=12 ZodBlockOK=12 JsonBlockOK=12
physiology/phyl142l-heart-circulation.pptx: pages=13 ZodPageOK=13 JsonPageOK=13 noteBlocks=13 ZodBlockOK=13 JsonBlockOK=13
```

**判定**：PASS。

### AC3

**执行命令 1（定向用例）**

```powershell
cd H:\ExamGraph\packages\docparse; pnpm exec vitest run src/__tests__/pptx-shapes.test.ts -t "PARSE-04 AC3" --reporter=verbose
```

**真实输出 1**

```text
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC3 —— 表格单元格 > 3x4 表格产出 12 个可定位的块
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC3 —— 表格单元格 > 单元格 bbox 落在表格框内且互不重叠
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC3 —— 抽取输入 > 结构化片段包含备注原文与页/块引用 56ms
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC3 —— 抽取输入 > 字符串渲染带确定性头行，正文与备注片段逐项匹配 18ms
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC3 —— 抽取输入 > 无备注页不产生备注片段 7ms
 Test Files  1 passed (1)
      Tests  3 passed | 21 skipped (24)
   Duration  1.34s (import 66%, transform 17%, tests 13%, worker 4%)
```

**执行命令 2（实际拼接输出，只读）**

```powershell
cd H:\ExamGraph; pnpm exec tsx "$env:TEMP\ac3-parse04-extraction.ts"
```

脚本核心：

```ts
import { buildExtractionSegments, parsePptx, renderExtractionInput } from 'H:/ExamGraph/packages/docparse/src/index.ts';
import { buildPptx } from 'H:/ExamGraph/packages/docparse/src/testing/pptx-builder.ts';
import { emptySlideSpec, notesHeavySpec } from 'H:/ExamGraph/packages/docparse/src/testing/fixtures.ts';

const pages = parsePptx(buildPptx(notesHeavySpec), { docId: 'notes-heavy' }).pages;
const segments = buildExtractionSegments(pages);
console.log('notes-heavy 片段数=', segments.length);
for (const s of segments) {
  console.log(`  [doc=${s.docId} page=${s.page} block=${s.blockId} kind=${s.kind} role=${s.role ?? '-'}] ${JSON.stringify(s.text)}`);
}
console.log(renderExtractionInput(segments));
const emptyPages = parsePptx(buildPptx(emptySlideSpec), { docId: 'empty' }).pages;
console.log('无备注对照 blocks=', JSON.stringify(emptyPages[0]?.blocks));
console.log('无备注对照 segments=', JSON.stringify(buildExtractionSegments(emptyPages)));
console.log('无备注对照 rendered=', JSON.stringify(renderExtractionInput(buildExtractionSegments(emptyPages))));
```

**真实输出 2**

```text
notes-heavy 片段数= 9
  [doc=notes-heavy page=1 block=sp2 kind=text role=title] "滑动窗口"
  [doc=notes-heavy page=1 block=sp3 kind=text role=body] "发送窗口与接收窗口"
  [doc=notes-heavy page=1 block=note!sp2 kind=note role=note] "注意窗口大小的单位是字节，不是报文段个数。"
  [doc=notes-heavy page=2 block=sp2 kind=text role=title] "拥塞控制"
  [doc=notes-heavy page=2 block=sp3 kind=text role=body] "慢启动\n拥塞避免\n快重传\n快恢复"
  [doc=notes-heavy page=2 block=note!sp2 kind=note role=note] "慢启动阈值 ssthresh 减半是快恢复的核心。"
  [doc=notes-heavy page=3 block=sp2 kind=text role=title] "超时重传"
  [doc=notes-heavy page=3 block=sp3 kind=text role=body] "RTO 的计算"
  [doc=notes-heavy page=3 block=note!sp2 kind=note role=note] "RTO = SRTT + 4 × RTTVAR。"

--- renderExtractionInput 原文 ---
[doc=notes-heavy page=1 block=sp2 kind=text role=title]
滑动窗口

[doc=notes-heavy page=1 block=sp3 kind=text role=body]
发送窗口与接收窗口

[doc=notes-heavy page=1 block=note!sp2 kind=note role=note]
注意窗口大小的单位是字节，不是报文段个数。

[doc=notes-heavy page=2 block=sp2 kind=text role=title]
拥塞控制

[doc=notes-heavy page=2 block=sp3 kind=text role=body]
慢启动
拥塞避免
快重传
快恢复

[doc=notes-heavy page=2 block=note!sp2 kind=note role=note]
慢启动阈值 ssthresh 减半是快恢复的核心。

[doc=notes-heavy page=3 block=sp2 kind=text role=title]
超时重传

[doc=notes-heavy page=3 block=sp3 kind=text role=body]
RTO 的计算

[doc=notes-heavy page=3 block=note!sp2 kind=note role=note]
RTO = SRTT + 4 × RTTVAR。
无备注对照页 blocks= []
无备注对照 segments= []
无备注对照 rendered= ""
```

**判定**：PASS。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | **FAIL** | 与 `qa_reports/PARSE-03-round1.md` §七 同一基线、同一次执行（2026-12-09 14:04:28–14:05:04）：lint/typecheck/各 workspace 测试通过，根级 `scripts` 测试 `Tests 1 failed | 48 passed (49)`，失败项为 `scripts/parse03-metrics.test.ts` 的 `TestTimeoutError: Test timed out in 5000ms`，退出码 1。日志：`C:\Users\lx8nb\AppData\Local\Temp\examgraph-verify-clean.log`。 |
| 本 feature 的公开契约 | PASS | 未改动 `DocBlock`/`DocPage` 字段形状；`notes.ts`、`extraction.ts` 通过 `packages/docparse/src/index.ts` 导出，`check:boundaries` 0 违规。 |
| JSON Schema 一致性 | PASS | `pnpm schema:check` → `全部 31 个 schema 一致`。 |
| 无密钥入库 | PASS | 新代码无凭据读取；`packages/docparse/src` 搜索密钥模式无匹配。 |
| 基线与越界核对 | 一致 | 验收前后 `git status --porcelain --untracked-files=all` 与 `git diff --stat` 未变化；完整清单见 PARSE-03 §七。 |

## 八、规格疑问（非阻塞）

1. **备注断言手抄**：见 §三“非阻塞但应修正的测试规范偏差”。AGENTS §9 要求从夹具源码自动提取，当前测试硬编码三条中文字符串；虽不会造成误判，但违反已裁决口径，建议随修复一并改。
2. **AC2 的“正文阅读序列不含备注”边界**：本 feature 只提供 `order=-1` 与正文 ID 稳定；真正的阅读序列由 PARSE-06 生成。若后续 PARSE-06 把 `note` 块纳入连续编号，需在 PARSE-06 的验收里补测；本 AC 当前按 `feature_list.json` 的字面只验证正反例与可回查，判 PASS。
3. **备注 bbox**：D2 未裁决，当前为零几何占位；本报告不作为失败依据，但消费方（WEB 证据抽屉）不得据此画框，建议在 D2 裁决时明确“零面积 bbox 不渲染”。

## 九、结论摘要

PARSE-04 的 AC1/AC2/AC3 全部通过：真实 25 页备注逐字符一致且归属正确，页码域未误收，两套契约的正反例与真实数据均符合。总判定 FAIL 仅因同一基线 `pnpm verify` 被 PARSE-03 的守卫超时拖失败；修复 PARSE-03 `scripts/parse03-metrics.test.ts:64` 后复跑本 feature 三条 AC 与 `pnpm verify` 即可归档。
