# 验收报告 · PARSE-04

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | PARSE-04 |
| feature_title | 抽取备注页（notesSlide）为 role=note 的块，并生成确定性抽取输入。 |
| 轮次 | round 3 |
| **本期项目进展日期** | **2026-12-09 / T2**（`feature_list.json` 中 `day: "T2"`） |
| 报告生成时间 | 2026-12-09 19:15 |
| 代码基线 | `acdc117`（HEAD）+ 本轮开始时 `git status --short` 所列共享工作区变更 |
| 验收方 | 独立验收子代理 |
| 判定 | **FAIL** |

本轮只写本报告与 `qa_reports/PARSE-01-round1.md`。未修改源码、测试断言、规格、feature_list、既有报告或 INDEX。

## 二、验收结果

**总判定：`FAIL`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | FAIL | notes-heavy 单测逐页比较夹具真值且无备注对照通过，但本轮未重新核对 manifest 中真实 PPTX 的逐页人工备注真值与实际块，验收 check 的真实样本范围缺证。 |
| AC2 | PASS | Zod 与两份 JSON Schema 的实例验证覆盖 note bbox 缺省/存在、正文 bbox、note kind/role/order 约束及正文 ID 稳定；导出一致性检查通过。 |
| AC3 | PASS | notes-heavy 夹具源备注逐项进入带页/块引用的抽取片段，渲染内容一致，无备注对照为空。 |

## 三、通过 / 失败原因

### AC1 失败

- **期望**：按 `feature_list.json` 的 check，逐页核对 manifest 中 PPTX 的有效备注正文、notes-heavy 夹具以及无备注对照，正文块应 100% 收录并归属原页，无备注页不得产生伪备注。规格 §5.3 要求从对应 slide 的 notesSlide 读取正文并保留在原页 blocks。
- **实际**：本轮定向测试 `PARSE-04 AC1` 的 4 个用例全通过，源码断言 notes-heavy 三页分别与 `notesHeavySpec.slides` 真值一致，并检查无备注页与仅页码占位符页无伪块；但本轮没有执行真实 manifest PPTX 的逐页人工真值比对。因此真实课件部分未达到独立验收充分条件，判 FAIL。
- **定位**：`packages/docparse/src/__tests__/pptx-shapes.test.ts:272-321` 只以合成夹具真值作逐页断言。真实样本清单位于 `data/fixtures/pptx/manifest.json`。既有 `qa_reports/PARSE-04-round2.md` 的真实样本输出是待验证声明，本轮未将其当作本轮证据。
- **影响范围**：真实 PPTX 备注关系、notesSlide 的正文/页码占位符识别和归属仍缺 round 3 的逐页证据。
- **严重级别**：P0，备注是 S3 的来源证据，漏抽或错页会影响后续知识点归属。

AC2 与 AC3 本轮均达到验收条件。AC2 源码审阅确认 Zod 两分支定义于 `packages/schema/src/doc.ts:56-95`，DocBlock 导出含 `anyOf`，DocPage 的 `blocks.items` 内联同一 `anyOf`。D1 测试对 note/role 单边标记、正文 `order=-1`、note 非负 order、任意块 `order=-2` 作拒绝断言。独立 Ajv+Zod 探针补验 note bbox 省略与存在、正文 bbox 存在，三种实例均通过 DocBlock 与 DocPage 两份 Schema。正文块带 bbox 的 fixture 在 `packages/schema/src/__fixtures__/samples.ts:43-61`。

## 四、复现步骤

环境：Windows 11、Node.js 22、pnpm 11。在 PowerShell 中执行：

```powershell
Set-Location H:\ExamGraph
pnpm --filter @examgraph\docparse exec vitest run src/__tests__/pptx-shapes.test.ts -t 'PARSE-04 AC1' --reporter=verbose
pnpm --filter @examgraph\docparse exec vitest run src/__tests__/pptx-shapes.test.ts -t 'PARSE-04 AC2' --reporter=verbose
pnpm --filter @examgraph\docparse exec vitest run src/__tests__/pptx-shapes.test.ts -t 'PARSE-04 AC3' --reporter=verbose
pnpm --filter @examgraph\docparse test
pnpm --filter @examgraph\schema test
pnpm schema:check
pnpm exec vitest run scripts/export-json-schema.test.ts
pnpm verify
```

AC2 的实例级正向 bbox 检查可用以下命令复现：

```powershell
Set-Location H:\ExamGraph
pnpm exec tsx -e "import Ajv2020 from 'ajv/dist/2020.js'; import { readFileSync } from 'node:fs'; import { DocBlockSchema, DocPageSchema } from './packages/schema/src/index.ts'; import { docPage, docBlock } from './packages/schema/src/__fixtures__/samples.ts'; const ajv = new Ajv2020({ strict: false }); const blockJson = JSON.parse(readFileSync('packages/schema/schemas/DocBlock.json', 'utf8')); const pageJson = JSON.parse(readFileSync('packages/schema/schemas/DocPage.json', 'utf8')); const note = { id: 'note!sp2', kind: 'note', role: 'note', text: 'note', order: -1 }; for (const c of [{ name: 'note-bbox-omitted', block: note }, { name: 'note-bbox-present', block: { ...note, bbox: { x0: 0.1, y0: 0.2, x1: 0.8, y1: 0.4 } } }, { name: 'body-bbox-present', block: docBlock }]) { const page = { ...docPage, blocks: [c.block] }; console.log(c.name + ': ZodDocBlock=' + DocBlockSchema.safeParse(c.block).success + ' JsonDocBlock=' + ajv.validate(blockJson, c.block) + ' ZodDocPage=' + DocPageSchema.safeParse(page).success + ' JsonDocPage=' + ajv.validate(pageJson, page)); }"
```

AC1 真实 PPTX 逐页核对的复现方式：从 `data/fixtures/pptx/manifest.json` 读取所有 PPTX，逐页独立枚举 notesSlide 有效正文，再与 `parsePptx` 对应 page 的 note block 逐字比较，并将无正文备注页计为 0。仅运行合成夹具命令不能复现该真实样本子项的缺证状态。

**复现稳定性**：合成夹具 AC1–AC3 和契约检查每次可重复；AC1 的真实样本比对本轮未执行。

**最小复现数据**：`packages/docparse/src/testing/fixtures.ts` 的 `notesHeavySpec` / `emptySlideSpec`；真实样本清单为 `data/fixtures/pptx/manifest.json`。

## 五、解决方案

**修复方案 A（完成 AC1 缺失的真实样本验收证据）**

- 改动文件：无需先改源码；验收复跑可使用只读脚本或测试命令。若将真实样本比较固化为回归守卫，再由开发方另行修改 `packages/docparse/src/__tests__/`。
- 改动内容：在本轮候选基线上逐个读取 manifest 中的 PPTX，独立解析 notesSlide 文本并跳过页码/页眉/页脚/日期占位符；按演示页序输出每页独立真值、解析 note block 文本、note id/role/order、相等结果及无备注页伪备注数。逐页比较所有可用真实样本后追加新一轮独立验收报告。
- 回归风险：真实 PPTX 可能含只有页码域的 notesSlide 部件，必须按有效正文页而不是 notesSlide 部件数量计算召回率。
- **验收复跑清单**：PARSE-04 AC1；如复验期间代码基线变化，复跑 AC2、AC3 与 `pnpm verify`。

## 六、证据附录

### AC1

**执行命令 1**

```powershell
Set-Location H:\ExamGraph
pnpm --filter @examgraph\docparse exec vitest run src/__tests__/pptx-shapes.test.ts -t 'PARSE-04 AC1' --reporter=verbose
```

**真实输出 1**

```text
 RUN  v5.1.2 H:/ExamGraph/packages/docparse

 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC1 —— 文本形状与基础坐标 > 标题与正文各自成块，id 来自 cNvPr，按段落合并
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC1 —— 文本形状与基础坐标 > bbox 用 sldSz 归一化到 0~1
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC1 —— 文本形状与基础坐标 > 占位符没有自带 xfrm 时继承版式几何
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC2 —— 组合形状子坐标 > chOff/chExt 与 off/ext 的缩放偏移与上游对照结果一致
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC2 —— 组合形状子坐标 > 嵌套组合逐层叠加变换
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC2 —— 组合形状子坐标 > 旋转 90° 的 bbox 按外接矩形计算
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC2 —— 组合形状子坐标 > 组合缺少 chOff/chExt 时保留子块并记 warning，不中断整页
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC3 —— 表格单元格 > 3x4 表格产出 12 个可定位的块
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC3 —— 表格单元格 > 单元格 bbox 落在表格框内且互不重叠
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC4 —— 页序、空页与页内 ID 唯一 > 乱序文件名按 sldIdLst 还原为演示顺序
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC4 —— 页序、空页与页内 ID 唯一 > 空白页保留原页号且零块，相邻页仍指向原页
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC4 —— 页序、空页与页内 ID 唯一 > empty-slide 夹具零块不抛错
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC4 —— 页序、空页与页内 ID 唯一 > 所有夹具的页内块 ID 唯一
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 其他形状：图片 / 图表 / SmartArt > 纯图页产出可引用的 image 块
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 其他形状：图片 / 图表 / SmartArt > 图表取类别名与系列名生成文本块
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 其他形状：图片 / 图表 / SmartArt > SmartArt 退化为 image 块并告警
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC1 —— 备注收录与归属 > notes-heavy 三页备注逐页归属原页 28ms
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC1 —— 备注收录与归属 > 无备注页不产生伪备注 3ms
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC1 —— 备注收录与归属 > 备注页只有页码占位符时不当作备注正文 4ms
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC1 —— 备注收录与归属 > 备注原文保真：引号与 XML 实体解码后不变 4ms
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC2 —— 备注 order 与正文序列 > 插入备注不改变正文块的 ID 与相对顺序
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC3 —— 抽取输入 > 结构化片段包含备注原文与页/块引用
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC3 —— 抽取输入 > 字符串渲染带确定性头行，正文与备注片段逐项匹配
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC3 —— 抽取输入 > 无备注页不产生备注片段

 Test Files  1 passed (1)
      Tests  4 passed | 20 skipped (24)
   Start at  19:04:07
   Duration  267ms (import 50%, tests 30%, transform 16%, worker 4%)
```

审阅源码：`packages/docparse/src/__tests__/pptx-shapes.test.ts:272-321` 将期望逐页从 `notesHeavySpec.slides.map((slide) => slide.notes ?? '')` 取得并逐页比较 note 文本、role、bbox 与 order。notes-heavy 三页真值见 `packages/docparse/src/testing/fixtures.ts:84-107`，依次是“注意窗口大小的单位是字节，不是报文段个数。”、“慢启动阈值 ssthresh 减半是快恢复的核心。”、“RTO = SRTT + 4 × RTTVAR。”。

**判定**：FAIL。合成夹具子项通过，真实 manifest PPTX 子项本轮缺少逐页实测输出。

### AC2

**执行命令 1（Zod D1 正反例）**

```powershell
Set-Location H:\ExamGraph
pnpm --filter @examgraph\schema exec vitest run src/__tests__/negative.test.ts -t 'D1' --reporter=verbose
```

**真实输出 1**

```text
 RUN  v5.1.2 H:/ExamGraph/packages/schema

 ↓ src/__tests__/negative.test.ts > AC2：Evidence 非法输入 > 传 { docId: 1 } 被拒，错误路径为 docId
 ↓ src/__tests__/negative.test.ts > AC2：Evidence 非法输入 > page 为 0 被拒（1-based），错误路径为 page
 ↓ src/__tests__/negative.test.ts > AC2：Evidence 非法输入 > page 为非整数被拒
 ↓ src/__tests__/negative.test.ts > AC2：Evidence 非法输入 > blocks 含空字符串被拒，路径指向具体下标
 ↓ src/__tests__/negative.test.ts > AC2：Evidence 非法输入 > 缺字段被拒，路径为缺失字段名
 ↓ src/__tests__/negative.test.ts > D2：文档诊断与类型非法输入 > 未知 DocKind 被拒
 ↓ src/__tests__/negative.test.ts > D2：文档诊断与类型非法输入 > 未知逐页诊断码被拒并指向 diagnostics
 ↓ src/__tests__/negative.test.ts > AC4：DiagramSpec 节点数与边数上限 > 18 个节点通过（边界内）
 ↓ src/__tests__/negative.test.ts > AC4：DiagramSpec 节点数与边数上限 > 19 个节点被拒，错误路径为 nodes（AC4）
 ↓ src/__tests__/negative.test.ts > AC4：DiagramSpec 节点数与边数上限 > 30 条边通过（边界内）
 ↓ src/__tests__/negative.test.ts > AC4：DiagramSpec 节点数与边数上限 > 31 条边被拒，错误路径为 edges
 ↓ src/__tests__/negative.test.ts > AC4：DiagramSpec 节点数与边数上限 > 上限常量与规格一致
 ↓ src/__tests__/negative.test.ts > AC2：其他 schema 的非法输入与错误路径 > KnowledgeNode.evidence 为空数组被拒（FR-04 至少 1 条）
 ↓ src/__tests__/negative.test.ts > AC2：其他 schema 的非法输入与错误路径 > KnowledgeNode.difficulty 为 6 被拒
 ↓ src/__tests__/negative.test.ts > AC2：其他 schema 的非法输入与错误路径 > KnowledgeNode.difficulty 为 0 被拒
 ↓ src/__tests__/negative.test.ts > AC2：其他 schema 的非法输入与错误路径 > pageSpan.from > to 被拒，路径指向 from
 ↓ src/__tests__/negative.test.ts > AC2：其他 schema 的非法输入与错误路径 > Lecture.outline 少于 3 段被拒
 ↓ src/__tests__/negative.test.ts > AC2：其他 schema 的非法输入与错误路径 > Lecture.outline 多于 6 段被拒
 ↓ src/__tests__/negative.test.ts > AC2：其他 schema 的非法输入与错误路径 > LectureSection.evidence 为空被拒（ADR-5 强制挂证据）
 ↓ src/__tests__/negative.test.ts > AC2：其他 schema 的非法输入与错误路径 > Lecture.selfCheck 必须恰好 3 条
 ↓ src/__tests__/negative.test.ts > AC2：其他 schema 的非法输入与错误路径 > Lecture.sourceCoverage 超出 0~1 被拒
 ↓ src/__tests__/negative.test.ts > AC2：其他 schema 的非法输入与错误路径 > VoiceProfile.rate 超出 0.9~1.2 被拒
 ↓ src/__tests__/negative.test.ts > AC2：DailyBudget.minutes < 30 被拒（FR-07）
 ↓ src/__tests__/negative.test.ts > AC2：UserStudyState.target 非 60/80/90 被拒
 ↓ src/__tests__/negative.test.ts > AC2：EdgeEdit 的 setType 必须带 type
 ↓ src/__tests__/negative.test.ts > AC2：EdgeEdit 未知 action 被拒
 ↓ src/__tests__/negative.test.ts > AC2：ConfusionFactors.penalty 超过 0.5 被拒
 ↓ src/__tests__/negative.test.ts > AC2：未知字段不被静默丢弃：strict 行为验证
 ✓ src/__tests__/negative.test.ts > D1：备注块的 kind/role/order 组合 > 备注块省略 bbox 通过 DocBlock 与 DocPage，不产生伪坐标 6ms
 ✓ src/__tests__/negative.test.ts > D1：备注块的 kind/role/order 组合 > kind / role 只标一个 note 被拒 1ms
 ✓ src/__tests__/negative.test.ts > D1：备注块的 kind/role/order 组合 > 正文块用 order=-1 被拒 0ms
 ✓ src/__tests__/negative.test.ts > D1：备注块的 kind/role/order 组合 > 备注块用非负 order 被拒 1ms
 ✓ src/__tests__/negative.test.ts > D1：备注块用 order=-2 被拒 0ms

 Test Files  1 passed (1)
      Tests  5 passed | 34 skipped (39)
   Start at  19:13:04
   Duration  286ms (import 69%, transform 21%, tests 7%, worker 3%)
```

**执行命令 2（Zod 与 DocBlock/DocPage JSON Schema 实例验证，note bbox 缺省/存在与正文 bbox）**

```powershell
Set-Location H:\ExamGraph
pnpm exec tsx -e "import Ajv2020 from 'ajv/dist/2020.js'; import { readFileSync } from 'node:fs'; import { DocBlockSchema, DocPageSchema } from './packages/schema/src/index.ts'; import { docPage, docBlock } from './packages/schema/src/__fixtures__/samples.ts'; const ajv = new Ajv2020({ strict: false }); const blockJson = JSON.parse(readFileSync('packages/schema/schemas/DocBlock.json', 'utf8')); const pageJson = JSON.parse(readFileSync('packages/schema/schemas/DocPage.json', 'utf8')); const note = { id: 'note!sp2', kind: 'note', role: 'note', text: 'note', order: -1 }; for (const c of [{ name: 'note-bbox-omitted', block: note }, { name: 'note-bbox-present', block: { ...note, bbox: { x0: 0.1, y0: 0.2, x1: 0.8, y1: 0.4 } } }, { name: 'body-bbox-present', block: docBlock }]) { const page = { ...docPage, blocks: [c.block] }; console.log(c.name + ': ZodDocBlock=' + DocBlockSchema.safeParse(c.block).success + ' JsonDocBlock=' + ajv.validate(blockJson, c.block) + ' ZodDocPage=' + DocPageSchema.safeParse(page).success + ' JsonDocPage=' + ajv.validate(pageJson, page)); }"
```

**真实输出 2**

```text
note-bbox-omitted: ZodDocBlock=true JsonDocBlock=true ZodDocPage=true JsonDocPage=true
note-bbox-present: ZodDocBlock=true JsonDocBlock=true ZodDocPage=true JsonDocPage=true
body-bbox-present: ZodDocBlock=true JsonDocBlock=true ZodDocPage=true JsonDocPage=true
```

**执行命令 3（JSON Schema 导出回归测试）**

```powershell
Set-Location H:\ExamGraph
pnpm exec vitest run scripts/export-json-schema.test.ts
```

**真实输出 3**

```text
 RUN  v5.1.2 H:/ExamGraph

 Test Files  1 passed (1)
      Tests  10 passed (10)
   Start at  19:05:26
   Duration  2.13s (tests 99%, import 1%)
```

**执行命令 4（Schema 与 JSON 导出一致性）**

```powershell
Set-Location H:\ExamGraph
pnpm schema:check
```

**真实输出 4**

```text
$ tsx scripts/export-json-schema.ts --check
== JSON Schema 一致性校验（Zod 即时输出 vs schemas/*.json） ==

  PASS  BBox                   一致
  PASS  DocBlock               一致
  PASS  DocDiagnostic          一致
  PASS  DocPage                一致
  PASS  Evidence               一致
  PASS  Chapter                一致
  PASS  KnowledgeNode          一致
  PASS  KnowledgeEdge          一致
  PASS  ExamQuestion           一致
  PASS  ScopeSignal             一致
  PASS  HomeworkItem            一致
  PASS  CourseGraph             一致
  PASS  LectureSection          一致
  PASS  Lecture                 一致
  PASS  DiagramNode             一致
  PASS  DiagramEdge             一致
  PASS  DiagramSpec             一致
  PASS  AudioSegment            一致
  PASS  AudioAsset              一致
  PASS  VoiceProfile            一致
  PASS  EdgeEdit                一致
  PASS  UserEdits               一致
  PASS  UserStudyState          一致
  PASS  LearningEvent           一致
  PASS  PlanParams              一致
  PASS  ExplainCard             一致
  PASS  PlanTask                一致
  PASS  ConfusionFactors        一致
  PASS  PlanDesign              一致
  PASS  Plan                   一致
  PASS  QuizItem                一致
  PASS  QuizItemValidated       一致

全部 32 个 schema 一致
```

**判定**：PASS。note bbox 可省略且可提供，正文 bbox 正向解析；两份 JSON Schema 与 Zod 实例结果相同。源码中的 D1 正反例另行逐项拒绝错误 note 标记和 order。

### AC3

**执行命令 1（PARSE-04 AC3 定向夹具测试）**

```powershell
Set-Location H:\ExamGraph
pnpm --filter @examgraph\docparse exec vitest run src/__tests__/pptx-shapes.test.ts -t 'PARSE-04 AC3' --reporter=verbose
```

**真实输出 1**

```text
 RUN  v5.1.2 H:/ExamGraph/packages/docparse

 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC1 —— 文本形状与基础坐标 > 标题与正文各自成块，id 来自 cNvPr，按段落合并
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC1 —— 文本形状与基础坐标 > bbox 用 sldSz 归一化到 0~1
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC1 —— 文本形状与基础坐标 > 占位符没有自带 xfrm 时继承版式几何
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC2 —— 组合形状子坐标 > chOff/chExt 与 off/ext 的缩放偏移与上游对照结果一致
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC2 —— 组合形状子坐标 > 嵌套组合逐层叠加变换
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC2 —— 组合形状子坐标 > 旋转 90° 的 bbox 按外接矩形计算
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC3 —— 表格单元格 > 3x4 表格产出 12 个可定位的块
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC3 —— 表格单元格 > 单元格 bbox 落在表格框内且互不重叠
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC4 —— 页序、空页与页内 ID 唯一 > 乱序文件名按 sldIdLst 还原为演示顺序
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC4 —— 页序、空页与页内 ID 唯一 > 空白页保留原页号且零块，相邻页仍指向原页
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC4 —— 页序、空页与页内 ID 唯一 > empty-slide 夹具零块不抛错
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC4 —— 页序、空页与页内 ID 唯一 > 所有夹具的页内块 ID 唯一
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 其他形状：图片 / 图表 / SmartArt > 纯图页产出可引用的 image 块
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 其他形状：图片 / 图表 / SmartArt > 图表取类别名与系列名生成文本块
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 其他形状：图片 / 图表 / SmartArt > SmartArt 退化为 image 块并告警
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC1 —— 备注收录与归属 > notes-heavy 三页备注逐页归属原页
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC1 —— 备注收录与归属 > 无备注页不产生伪备注
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC1 —— 备注收录与归属 > 备注页只有页码占位符时不当作备注正文
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC1 —— 备注收录与归属 > 备注原文保真：引号与 XML 实体解码后不变
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC2 —— 备注 order 与正文序列 > 插入备注不改变正文块的 ID 与相对顺序
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC3 —— 抽取输入 > 结构化片段包含备注原文与页/块引用 28ms
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC3 —— 抽取输入 > 字符串渲染带确定性头行，正文与备注片段逐项匹配 10ms
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC3 —— 抽取输入 > 无备注页不产生备注片段 3ms

 Test Files  1 passed (1)
      Tests  3 passed | 21 skipped (24)
   Start at  19:05:08
   Duration  272ms (import 49%, tests 32%, transform 15%, worker 3%)
```

`packages/docparse/src/__tests__/pptx-shapes.test.ts:342-375` 从 `notesHeavySpec` 实际解析结果生成 segments，断言第一条备注的 `docId/page/blockId/kind/role/text` 与夹具源完全相同，渲染包含第 1、3 页引用及原文；`emptySlideSpec` 对照要求 segments 为 `[]` 且 rendered 为 `''`。

**执行命令 2（docparse workspace 全量测试）**

```powershell
Set-Location H:\ExamGraph
pnpm --filter @examgraph\docparse test
```

**真实输出 2**

```text
$ vitest run

 RUN  v5.1.2 H:/ExamGraph/packages/docparse

 Test Files  7 passed (7)
      Tests  87 passed (87)
   Start at  19:06:43
   Duration  457ms (tests 50%, import 38%, transform 7%, worker 6%)
```

**判定**：PASS。夹具源三页备注作为结构化片段及渲染输入保留原文和页/块归属，无备注对照没有片段或渲染内容。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | PASS | 本报告下方原始输出，退出码 0。 |
| `pnpm schema:check` | PASS | §六 AC2 执行命令 4，32 个 schema 一致。 |
| 本 feature 公开契约 | PASS | `DocBlock`/`DocPage` 字段与 D1 note/content union 源码及导出 JSON Schema 对照一致；执行命令见 §六 AC2。 |
| 密钥与包边界 | PASS | `pnpm verify` 中 `check:boundaries` 为 37 个文件、0 违规，strict 正反例通过；本轮未发现本 feature 相关密钥变更。 |

`pnpm verify` 真实输出：

```text
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
Scope: 9 of 10 workspace projects
packages/schema typecheck$ tsc --noEmit -p tsconfig.json
apps/web typecheck$ vue-tsc --noEmit -p tsconfig.json
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
packages/db typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck: Done
packages/media typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck: Done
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
packages/schema test:  RUN  v5.1.2 H:/ExamGraph/packages/schema
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests 81 passed (81)
packages/schema test:    Start at 19:06:59
packages/schema test:    Duration 324ms (import 66%, tests 21%, transform 10%, worker 3%)
packages/schema test: Done
apps/web test$ vitest run
packages/engine test$ vitest run
packages/db test$ vitest run
packages/docparse test$ vitest run
packages/engine test: RUN v5.1.2 H:/ExamGraph/packages/engine
packages/docparse test: RUN v5.1.2 H:/ExamGraph/packages/docparse
packages/db test: RUN v5.1.2 H:/ExamGraph/packages/db
apps/web test: RUN v5.1.2 H:/ExamGraph/apps/web
packages/engine test: Test Files 1 passed (1)
packages/engine test: Tests 1 passed (1)
packages/engine test: Start at 19:06:59
packages/engine test: Duration 300ms (import 49%, worker 24%, transform 19%, tests 7%, environment 1%)
packages/engine test: Done
packages/docparse test: Test Files 7 passed (7)
packages/docparse test: Tests 87 passed (87)
packages/docparse test: Start at 19:06:59
packages/docparse test: Duration 609ms (tests 49%, import 38%, transform 6%, worker 6%)
packages/docparse test: Done
packages/media test$ vitest run
packages/db test: Test Files 1 passed | 1 skipped (2)
packages/db test: Tests 38 passed | 6 skipped (44)
packages/db test: Start at 19:06:59
packages/db test: Duration 855ms (import 95%, transform 2%, worker 2%, tests 1%)
packages/db test: Done
packages/media test: RUN v5.1.2 H:/ExamGraph/packages/media
packages/media test: Test Files 1 passed (1)
packages/media test: Tests 1 passed (1)
packages/media test: Start at 19:07:00
packages/media test: Duration 187ms (import 50%, transform 23%, worker 18%, tests 9%, environment 1%)
packages/media test: Done
apps/web test$ vitest run
apps/web test: Test Files 1 passed (1)
apps/web test: Tests 1 passed (1)
apps/web test: Start at 19:07:00
apps/web test: Duration 1.39s (environment 80%, import 17%, transform 1%, tests 1%)
apps/web test: Done
packages/eval test$ vitest run
packages/agent test$ vitest run
packages/agent test: RUN v5.1.2 H:/ExamGraph/packages/agent
packages/eval test: RUN v5.1.2 H:/ExamGraph/packages/eval
packages/agent test: Test Files 1 passed (1)
packages/agent test: Tests 1 passed (1)
packages/agent test: Start at 19:07:02
packages/agent test: Duration 187ms (import 49%, transform 22%, worker 19%, tests 9%, environment 1%)
packages/eval test: Test Files 1 passed (1)
packages/eval test: Tests 1 passed (1)
packages/eval test: Start at 19:07:02
packages/eval test: Duration 186ms (import 48%, transform 25%, worker 17%, tests 10%, environment 1%)
packages/agent test: Done
packages/eval test: Done
apps/api test$ vitest run
apps/api test: RUN v5.1.2 H:/ExamGraph/apps/api
apps/api test: {"level":30,"time":1796814423253,"pid":78360,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1796814423257,"pid":78360,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":2.8056000000000267,"msg":"request completed"}
apps/api test: Test Files 4 passed (4)
apps/api test: Tests 12 passed (12)
apps/api test: Start at 19:07:02
apps/api test: Duration 671ms (import 72%, tests 21%, transform 6%, worker 2%)
apps/api test: Done

 RUN v5.1.2 H:/ExamGraph

 Test Files 4 passed (4)
 Tests 49 passed (49)
 Start at 19:07:03
 Duration 3.04s (tests 97%, import 2%, transform 1%)

$ tsx scripts/check-boundaries.ts
== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==

[packages/schema] 扫描 13 个源文件，命中 0 处

[packages/engine] 扫描 2 个源文件，命中 0 处

[packages/docparse] 扫描 22 个源文件，命中 0 处

合计：37 个文件，0 处违规（允许范围：0）
$ tsx scripts/check-strict.ts
== 严格模式正向验证（真实代码零错误） ==
PASS 根 tsconfig 无错误
$ tsx scripts/check-strict.ts "--negative"
== 严格模式反例验证（探针必须被 tsc 抓到） ==
PASS 隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
.tmp/strict-C2rXrA/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-C2rXrA/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-C2rXrA/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-C2rXrA/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
```

## 八、规格疑问

无。AC1 本轮判 FAIL 是实际验收执行范围缺失真实 manifest PPTX 的逐页比较，不是规格冲突。

## 九、结论摘要

PARSE-04 round 3 总判定 FAIL。AC2、AC3 PASS，`pnpm verify` 与 32 项 Schema 导出一致性均通过。AC1 的 notes-heavy 合成真值与无备注对照通过，但本轮缺少 manifest 真实 PPTX 的逐页人工备注真值对照输出。补齐该证据后重跑 AC1 独立验收。
