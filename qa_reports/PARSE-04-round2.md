# 验收报告 · PARSE-04

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | PARSE-04 |
| feature_title | 抽取备注页（notesSlide）为 role=note 的块，并生成确定性抽取输入。 |
| 轮次 | round 2 |
| **本期项目进展日期** | **2026-12-09 / T2**（`feature_list.json` 的 `day: "T2"`；本次验收命令实际执行于 2026-12-09 14:19–14:27） |
| 报告生成时间 | 2026-12-09 14:27 |
| 代码基线 | `0dd3454a4e18d63082d224fb9ff336ac8a01fad9`（HEAD）+ **未提交工作区变更**（与 `qa_reports/PARSE-03-round2.md` §七 相同基线；验收前后工作区清单一致）。 |
| 验收方 | qa-parse-03-04-round2（独立子代理，全新上下文，未参与实现） |
| 判定 | **PASS** |

> 权限声明：本轮只读源码与规格，执行命令，构造只读探针（全部位于 `%TEMP%\qa-parse-r2`，不写入仓库），写入 `qa_reports/PARSE-03-round2.md` 与 `qa_reports/PARSE-04-round2.md`。未修改任何源码、测试断言、schema、夹具、真值或规格文件。

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | notes-heavy 三页逐页归属（4 条定向用例全绿）；真实课件 microeconomics 12/12、physiology 13/13 的备注原文与独立 XML 枚举逐字符一致，正文不一致 0、伪备注 0；计网 112 个、概率 3 个只有页码/空正文的 notes 部件页均未产生备注块。 |
| AC2 | PASS | Zod 5 条 D1 正反例全绿；`DocBlock.json` / `DocPage.json` 内联 anyOf 的导出约束用例通过；验收方独立递归校验器对 7 个正反例的结果与 Zod 完全一致；真实 25 个 note 块与 25 个页面同时通过两套契约；插入备注前后正文块 id/order 不变。 |
| AC3 | PASS | notes-heavy 实际生成 9 个片段（3 个 note 片段），每段带 `docId/page/blockId/kind/role`；`renderExtractionInput` 原文含页码与块引用；无备注对照 `blocks: []`、片段 `[]`、渲染 `""`；解析备注与夹具源码逐页一致。 |

## 三、通过 / 失败原因

全部 AC 达成。上一轮的 AC1–AC3 本身已 PASS，本轮按要求在共同基线重新全跑，结果与上一轮一致；上一轮导致总判定 FAIL 的唯一原因是同一基线的 `pnpm verify` 被 PARSE-03 的指标守卫超时拖失败，本轮该超时已消失，`pnpm verify` 退出码 0（见 §七）。

上一轮的非 AC 发现均已处理：

- **备注断言手抄**：`packages/docparse/src/__tests__/pptx-shapes.test.ts` 第 271、349、356–357 行已改为从 `notesHeavySpec.slides[].notes` 派生，不再硬编码备注字符串，符合 AGENTS §9 裁决。
- **合成夹具不同步**：6 个夹具与 `sample.pptx` 已与当前 builder 逐字节一致。
- **Office 锁文件**：`~$01-overview.pptx` 已被 `.gitignore:30` 的 `~$*` 忽略且不在 `git status` 中。

## 四、复现步骤

> 环境：Windows 11 / PowerShell 7 / Node 22 / pnpm 11。命令默认在 `H:\ExamGraph` 执行。

```powershell
cd H:\ExamGraph

# 1) 共同基线全量检查
pnpm verify

# 2) AC1 的合成夹具用例
cd H:\ExamGraph\packages\docparse
pnpm exec vitest run src/__tests__/pptx-shapes.test.ts -t "PARSE-04 AC1" --reporter=verbose

# 3) AC1 的真实课件备注逐页核对（只读探针，脚本见 §六 AC1）
cd H:\ExamGraph
pnpm exec tsx "C:\Users\lx8nb\AppData\Local\Temp\qa-parse-r2\ac1-notes.ts"

# 4) AC2 的 Zod 正反例与 JSON Schema 导出约束
cd H:\ExamGraph\packages\schema
pnpm exec vitest run src/__tests__/negative.test.ts -t "D1" --reporter=verbose
cd H:\ExamGraph
pnpm exec vitest run scripts/export-json-schema.test.ts -t "D1" --reporter=verbose

# 5) AC2 的实例级 JSON Schema 正反例 + 真实备注块（只读探针）
pnpm exec tsx "C:\Users\lx8nb\AppData\Local\Temp\qa-parse-r2\ac2-contract.ts"

# 6) AC3 的定向用例与真实抽取输入
cd H:\ExamGraph\packages\docparse
pnpm exec vitest run src/__tests__/pptx-shapes.test.ts -t "PARSE-04 AC3" --reporter=verbose
cd H:\ExamGraph
pnpm exec tsx "C:\Users\lx8nb\AppData\Local\Temp\qa-parse-r2\ac3-extraction.ts"

# 7) 夹具同步复核（只读探针）
pnpm exec tsx "C:\Users\lx8nb\AppData\Local\Temp\qa-parse-r2\fixtures-sync.ts"
```

**复现稳定性**：AC1–AC3 每次必现通过。

**最小复现数据**：

- `data/fixtures/pptx/microeconomics/friberg-supply-and-demand.pptx`（12 页备注）
- `data/fixtures/pptx/physiology/phyl142l-heart-circulation.pptx`（13 页备注）
- `data/fixtures/pptx/computer-networks/01-overview.pptx`（112 个只有页码域的 notes 部件）
- `data/fixtures/pptx/probability/lecture-1-4-classical-model.pptx`（3 个 `<number>` 域 notes 部件）
- 合成夹具：`packages/docparse/src/testing/fixtures.ts` 的 `notesHeavySpec` / `emptySlideSpec`

**只读探针脚本**（验收方本轮编写，位于 `%TEMP%\qa-parse-r2\`）：

- `ac1-notes.ts`：不经解析器的独立 XML 枚举，逐页比对备注原文与归属（见 §六 AC1）
- `ac2-contract.ts`：递归校验两份 JSON Schema 与 Zod 的 7 个正反例 + 真实备注块（见 §六 AC2）
- `ac3-extraction.ts`：对实际解析结果调用 `buildExtractionSegments` / `renderExtractionInput`（见 §六 AC3）
- `fixtures-sync.ts`：夹具与 builder 输出逐字节比较

## 五、解决方案

**本 feature 无行为修复需求。**

交付前（非 AC 阻塞）：与 PARSE-03 一并提交 `DocBlock`/`DocPage` 的 Zod 与 JSON Schema 变更、`notes.ts`、`extraction.ts`、`pptx-shapes.test.ts` 及相关测试；确认 `pnpm schema:check` 仍为 31/31 一致（本轮已确认）。

**建议（不阻塞）**：

- D2 未裁决前，备注 bbox 仍是零几何占位；建议在 D2 裁决时明确“零面积 bbox 不渲染”，避免消费方据此高亮。
- `parse03-truth-review.md` 的声明人/日期补全与本 feature 无关，但在同一提交中一并处理更完整。

**验收复跑清单**：无需复跑；如需回归，AC1–AC3 与 `pnpm verify` 按 §四 全跑。

## 六、证据附录

### AC1

**执行命令 1（合成夹具定向用例）**

```powershell
cd H:\ExamGraph\packages\docparse; pnpm exec vitest run src/__tests__/pptx-shapes.test.ts -t "PARSE-04 AC1" --reporter=verbose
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
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC1 —— 备注收录与归属 > notes-heavy 三页备注逐页归属原页 29ms
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC1 —— 备注收录与归属 > 无备注页不产生伪备注 4ms
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC1 —— 备注收录与归属 > 备注页只有页码占位符时不当作备注正文 4ms
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC1 —— 备注收录与归属 > 备注原文保真：引号与 XML 实体解码后不变 4ms
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC2 —— 备注 order 与正文序列 > 插入备注不改变正文块的 ID 与相对顺序
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC3 —— 抽取输入 > 结构化片段包含备注原文与页/块引用
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC3 —— 抽取输入 > 字符串渲染带确定性头行，正文与备注片段逐项匹配
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC3 —— 抽取输入 > 无备注页不产生备注片段

 Test Files  1 passed (1)
      Tests  4 passed | 20 skipped (24)
   Start at  14:24:52
   Duration  629ms (import 65%, transform 17%, tests 14%, worker 4%)
```

**执行命令 2（真实课件逐页核对，独立 XML 枚举，只读）**

```powershell
cd H:\ExamGraph; pnpm exec tsx "C:\Users\lx8nb\AppData\Local\Temp\qa-parse-r2\ac1-notes.ts"
```

**真实输出 2**

```text
microeconomics/friberg-supply-and-demand.pptx: 有正文备注页=12 产出note块=12 note块总数=12 正文不一致=0 伪备注=0 只有页码/空正文的notes部件页=0（例：）
  page 1: id=note!sp3 kind=note role=note order=-1 字符一致=true
    raw="Have learners use Figure 2.2 to read how much buyers would want at two prices, holding other determinants fixed. This di"
    got="Have learners use Figure 2.2 to read how much buyers would want at two prices, holding other determinants fixed. This di"
  page 2: id=note!sp3 kind=note role=note order=-1 字符一致=true
    raw="Trace the two points along the same curve. The price of the good itself changes. Hold income, tastes and the prices of r"
    got="Trace the two points along the same curve. The price of the good itself changes. Hold income, tastes and the prices of r"
physiology/phyl142l-heart-circulation.pptx: 有正文备注页=13 产出note块=13 note块总数=13 正文不一致=0 伪备注=0 只有页码/空正文的notes部件页=0（例：）
  page 1: id=note!sp3 kind=note role=note order=-1 字符一致=true
    raw="Use the text slides to review normal structure and function. On each image-only plate, name the structures or describe t"
    got="Use the text slides to review normal structure and function. On each image-only plate, name the structures or describe t"
  page 2: id=note!sp3 kind=note role=note order=-1 字符一致=true
    raw="In an anterior view, the subject’s right is on the viewer’s left. Recall the names of the two atrioventricular valves an"
    got="In an anterior view, the subject’s right is on the viewer’s left. Recall the names of the two atrioventricular valves an"
computer-networks/01-overview.pptx: 有正文备注页=0 产出note块=0 note块总数=0 正文不一致=0 伪备注=0 只有页码/空正文的notes部件页=112（例：1,13,18,19,22,23）
probability/lecture-1-4-classical-model.pptx: 有正文备注页=0 产出note块=0 note块总数=0 正文不一致=0 伪备注=0 只有页码/空正文的notes部件页=3（例：11,12,14）
EXITCODE=0
```

> 说明：`raw=` 由不经过 `parsePptx` 的独立 XML 枚举得到（仅对 `a:p/a:r/a:t` 合并，并跳过 `sldNum/hdr/ftr/dt` 占位符），`got=` 为解析器返回的 note 块原文。统计行的“正文不一致=0”覆盖全部 25 个有正文备注页；输出中 `raw/got` 各截取前 120 字符以控制篇幅，一致性以完整字符串比较为准（`字符一致=true`）。

**判定**：PASS。25 个有正文备注页全部收录且归属正确，页码域未被误收为备注，无备注页无伪备注。

### AC2

**执行命令 1（Zod D1 正反例）**

```powershell
cd H:\ExamGraph\packages\schema; pnpm exec vitest run src/__tests__/negative.test.ts -t "D1" --reporter=verbose
```

**真实输出 1**

```text
 RUN  v5.1.2 H:/ExamGraph/packages/schema

 ↓ src/__tests__/negative.test.ts > AC2：Evidence 非法输入 > 传 { docId: 1 } 被拒，错误路径为 docId
 ↓ src/__tests__/negative.test.ts > AC2：Evidence 非法输入 > page 为 0 被拒（1-based），错误路径为 page
 ↓ src/__tests__/negative.test.ts > AC2：Evidence 非法输入 > page 为非整数被拒
 ↓ src/__tests__/negative.test.ts > AC2：Evidence 非法输入 > blocks 含空字符串被拒，路径指向具体下标
 ↓ src/__tests__/negative.test.ts > AC2：Evidence 非法输入 > 缺字段被拒，路径为缺失字段名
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
 ↓ src/__tests__/negative.test.ts > AC2：其他 schema 的非法输入与错误路径 > DailyBudget.minutes < 30 被拒（FR-07）
 ↓ src/__tests__/negative.test.ts > AC2：其他 schema 的非法输入与错误路径 > UserStudyState.target 非 60/80/90 被拒
 ↓ src/__tests__/negative.test.ts > AC2：其他 schema 的非法输入与错误路径 > EdgeEdit 的 setType 必须带 type
 ↓ src/__tests__/negative.test.ts > AC2：其他 schema 的非法输入与错误路径 > EdgeEdit 未知 action 被拒
 ↓ src/__tests__/negative.test.ts > AC2：其他 schema 的非法输入与错误路径 > ConfusionFactors.penalty 超过 0.5 被拒
 ↓ src/__tests__/negative.test.ts > AC2：其他 schema 的非法输入与错误路径 > 未知字段不被静默丢弃：strict 行为验证
 ✓ src/__tests__/negative.test.ts > D1：备注块的 kind/role/order 组合 > 合法的备注块通过 DocBlock 与 DocPage 5ms
 ✓ src/__tests__/negative.test.ts > D1：备注块的 kind/role/order 组合 > kind / role 只标一个 note 被拒 1ms
 ✓ src/__tests__/negative.test.ts > D1：备注块的 kind/role/order 组合 > 正文块用 order=-1 被拒 0ms
 ✓ src/__tests__/negative.test.ts > D1：备注块的 kind/role/order 组合 > 备注块用非负 order 被拒 1ms
 ✓ src/__tests__/negative.test.ts > D1：备注块的 kind/role/order 组合 > 任何块用 order=-2 被拒 0ms
 ↓ src/__tests__/negative.test.ts > QuizItem 题型交叉约束 > single_choice 缺 options 被拒，路径为 options
 ↓ src/__tests__/negative.test.ts > QuizItem 题型交叉约束 > single_choice 只有 1 个选项被拒
 ↓ src/__tests__/negative.test.ts > QuizItem 题型交叉约束 > numeric_fill 缺 numericTolerance 被拒
 ↓ src/__tests__/negative.test.ts > QuizItem 题型交叉约束 > numeric_fill 带 tolerance 通过
 ↓ src/__tests__/negative.test.ts > QuizItem 题型交叉约束 > true_false 的 answerKey 非 true/false 被拒
 ↓ src/__tests__/negative.test.ts > QuizItem 题型交叉约束 > 基础 QuizItemSchema 不做交叉校验（保持规格 §5.11 的原始形状）

 Test Files  1 passed (1)
      Tests  5 passed | 32 skipped (37)
   Start at  14:26:01
   Duration  693ms (import 77%, transform 17%, worker 4%, tests 2%)
```

**执行命令 2（JSON Schema 导出约束）**

```powershell
cd H:\ExamGraph; pnpm exec vitest run scripts/export-json-schema.test.ts -t "D1" --reporter=verbose
```

**真实输出 2**

```text
 RUN  v5.1.2 H:/ExamGraph

 ↓ scripts/export-json-schema.test.ts > AC3：JSON Schema 与 Zod 一致 > 已生成文件与 Zod 即时输出完全一致（diff 为空）
 ↓ scripts/export-json-schema.test.ts > AC3：JSON Schema 与 Zod 一致 > registry 里每个 schema 都有对应 JSON 文件
 ↓ scripts/export-json-schema.test.ts > AC3：JSON Schema 与 Zod 一致 > 导出的 JSON Schema 保留了关键约束（不是空壳）
 ✓ scripts/export-json-schema.test.ts > AC3：JSON Schema 与 Zod 一致 > D1 备注顺序约束被导出为 DocBlock / DocPage 的 anyOf 3ms
 ↓ scripts/export-json-schema.test.ts > AC3：JSON Schema 与 Zod 一致 > 每个 JSON Schema 都带 title 与 description（供 LLM Structured Output 自解释）
 ↓ scripts/export-json-schema.test.ts > AC3 反向：漂移必须被发现 > 改坏一份 JSON Schema 的约束，校验必须 FAIL 并点名
 ↓ scripts/export-json-schema.test.ts > AC3 反向：漂移必须被发现 > 删除一份 JSON Schema，校验必须 FAIL 并报缺失
 ↓ scripts/export-json-schema.test.ts > 导出稳定性 > 重复导出得到相同字节（幂等）
 ↓ scripts/export-json-schema.test.ts > 导出稳定性 > 键顺序不影响一致性判定（canonical 化）
 ↓ scripts/export-json-schema.test.ts > 导出稳定性 > 临时目录不产生副作用（导出目标固定在 packages/schema/schemas）

 Test Files  1 passed (1)
      Tests  1 passed | 9 skipped (10)
   Start at  14:26:03
   Duration  396ms (import 61%, worker 18%, transform 14%, tests 6%)
```

**执行命令 3（实例级 JSON Schema 正反例 + 真实备注块，只读探针）**

```powershell
cd H:\ExamGraph; pnpm exec tsx "C:\Users\lx8nb\AppData\Local\Temp\qa-parse-r2\ac2-contract.ts"
```

**真实输出 3**

```text
=== Zod 与 JSON Schema 正反例 ===
备注块合法 kind/role=note order=-1: expect=PASS | JsonDocBlock=PASS JsonDocPage=PASS inline=PASS | ZodDocBlock=PASS ZodDocPage=PASS
备注块 role=body: expect=REJECT | JsonDocBlock=REJECT JsonDocPage=REJECT inline=REJECT | ZodDocBlock=REJECT ZodDocPage=REJECT
text 块 role=note: expect=REJECT | JsonDocBlock=REJECT JsonDocPage=REJECT inline=REJECT | ZodDocBlock=REJECT ZodDocPage=REJECT
正文块 order=-1: expect=REJECT | JsonDocBlock=REJECT JsonDocPage=REJECT inline=REJECT | ZodDocBlock=REJECT ZodDocPage=REJECT
备注块 order=0: expect=REJECT | JsonDocBlock=REJECT JsonDocPage=REJECT inline=REJECT | ZodDocBlock=REJECT ZodDocPage=REJECT
备注块 order=3: expect=REJECT | JsonDocBlock=REJECT JsonDocPage=REJECT inline=REJECT | ZodDocBlock=REJECT ZodDocPage=REJECT
任何块 order=-2: expect=REJECT | JsonDocBlock=REJECT JsonDocPage=REJECT inline=REJECT | ZodDocBlock=REJECT ZodDocPage=REJECT
=== 真实备注块通过两套契约 ===
microeconomics/friberg-supply-and-demand.pptx: pages=12 ZodPageOK=12 JsonPageOK=12 noteBlocks=12 ZodBlockOK=12 JsonBlockOK=12
physiology/phyl142l-heart-circulation.pptx: pages=13 ZodPageOK=13 JsonPageOK=13 noteBlocks=13 ZodBlockOK=13 JsonBlockOK=13
EXITCODE=0
```

**判定**：PASS。备注/正文两分支的合法与 6 类非法组合在两套契约下判定完全一致；真实 25 个 note 块与 25 个页面均通过。插入备注前后正文块 ID 与顺序不变由执行命令 1 的定向用例覆盖。

### AC3

**执行命令 1（定向用例）**

```powershell
cd H:\ExamGraph\packages\docparse; pnpm exec vitest run src/__tests__/pptx-shapes.test.ts -t "PARSE-04 AC3" --reporter=verbose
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
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC1 —— 备注收录与归属 > notes-heavy 三页备注逐页归属原页
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC1 —— 备注收录与归属 > 无备注页不产生伪备注
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC1 —— 备注收录与归属 > 备注页只有页码占位符时不当作备注正文
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC1 —— 备注收录与归属 > 备注原文保真：引号与 XML 实体解码后不变
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC2 —— 备注 order 与正文序列 > 插入备注不改变正文块的 ID 与相对顺序
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC3 —— 抽取输入 > 结构化片段包含备注原文与页/块引用 28ms
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC3 —— 抽取输入 > 字符串渲染带确定性头行，正文与备注片段逐项匹配 10ms
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC3 —— 抽取输入 > 无备注页不产生备注片段 4ms

 Test Files  1 passed (1)
      Tests  3 passed | 21 skipped (24)
   Start at  14:24:56
   Duration  707ms (import 67%, transform 17%, tests 12%, worker 4%)
```

**执行命令 2（实际拼接输出，只读）**

```powershell
cd H:\ExamGraph; pnpm exec tsx "C:\Users\lx8nb\AppData\Local\Temp\qa-parse-r2\ac3-extraction.ts"
```

**真实输出 2**

```text
notes-heavy 片段数=9，其中备注片段=3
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
无备注对照 blocks= []
无备注对照 segments= []
无备注对照 rendered= ""
夹具源码备注与解析备注逐页一致= true
EXITCODE=0
```

**判定**：PASS。9 个片段含 3 个 note 片段，页/块引用与文本逐项匹配；无备注页三类输出均为空；解析备注与夹具源码逐页一致。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | **PASS** | 与 `qa_reports/PARSE-03-round2.md` §七 同一基线、同一次执行（2026-12-09 14:23）：`VERIFY_EXITCODE=0`。`packages/docparse test: Test Files 4 passed (4)`、`Tests 75 passed (75)`（`pptx-shapes.test.ts (24 tests)` 全部通过）；根级 `scripts` 测试 `Test Files 4 passed (4)`、`Tests 49 passed (49)`。完整日志：`C:\Users\lx8nb\AppData\Local\Temp\qa-parse-r2\verify-round2.log`。 |
| 本 feature 的公开契约 | PASS | 未改动 `DocBlock`/`DocPage` 既有字段形状；`notes.ts`、`extraction.ts` 经 `packages/docparse/src/index.ts` 导出；`check:boundaries` 0 违规。 |
| JSON Schema 一致性 | PASS | `pnpm schema:check` → `全部 31 个 schema 一致`（与 PARSE-03 §七 同一输出，退出码 0）。 |
| 无密钥入库 | PASS | `packages/docparse/src/**/*.ts` 与 `scripts/*.ts` 密钥模式扫描 `NO_MATCH`（见 PARSE-03 §七）。 |
| 基线与越界核对 | 一致 | 验收前后 `git status --porcelain --untracked-files=all` 相比，仅新增本轮两份 `qa_reports/PARSE-0*-round2.md`；其余清单完全相同。完整清单见 PARSE-03 §七。 |

## 八、规格疑问（非阻塞）

1. **备注断言来源**：上一轮指出的手抄问题已修复（`pptx-shapes.test.ts` 第 271、349、356–357 行从 `notesHeavySpec.slides[].notes` 派生），本轮确认不再存在硬编码备注字符串。
2. **AC2 的“正文阅读序列不含备注”边界**：本 feature 只提供 `order=-1` 与正文 ID/顺序稳定；真正的连续阅读顺序属 PARSE-06。本 AC 按 `feature_list.json` 的字面判 PASS。
3. **备注 bbox 零几何**：D2 未裁决，`notes.ts` 暂用 `{0,0,0,0}` 占位；本报告不作为失败依据，建议 D2 裁决时明确“零面积 bbox 不渲染”。
4. **页码占位符的判定范围**：`notes.ts` 跳过 `sldNum/hdr/ftr/dt` 四类占位符，且只取 `a:p/a:r/a:t`，因此 `slidenum` 域（`<a:fld>`）天然不计入正文。计网 112 页、概率 3 页的实测结果与 `docs/upstream-reuse.md` 第 59 行的独立清点（0/12/13/0 个有正文备注）一致。

## 九、结论摘要

PARSE-04 round 2 的 AC1–AC3 全部 PASS：真实 25 页备注逐字符一致且归属正确，页码域未误收，两套契约的正反例与真实备注块均符合，抽取输入含页/块引用且无备注页为空。上一轮的总判定 FAIL 仅由 PARSE-03 守卫超时拖累，本轮 `pnpm verify` 退出码 0，批次附加检查通过；可随本批归档提交。
