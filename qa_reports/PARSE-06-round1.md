# 验收报告 · PARSE-06

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | PARSE-06 |
| feature_title | 按文档 §3.2 的五条规则确定性推断阅读顺序，供后续抽取与 TTS 口播稿使用。 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-10 / T3**（`feature_list.json` 的 `day: "T3"`；本次验收命令实际执行于 2026-12-10 00:54–01:01） |
| 报告生成时间 | 2026-12-10 01:10 |
| 代码基线 | `05fbe87285ce6e9da7eeefcef3a2fe3d74b82abe`（HEAD）+ **未提交工作区变更**：新增 `packages/docparse/src/pptx/reading-order.ts`、`packages/docparse/src/pptx/normalize.ts`、`packages/docparse/src/mismatch.ts`、`packages/docparse/src/__tests__/{pptx-reading-order,pptx-normalize,mismatch}.test.ts`、`scripts/parse07-real-samples.test.ts`；修改 `packages/docparse/src/index.ts`、`packages/docparse/src/pptx/parse.ts`、`packages/docparse/src/pptx/shapes.ts`。验收前后 `git status --porcelain` 完全一致。 |
| 验收方 | qa-parse-06-07-round1（独立子代理，全新上下文，未参与实现） |
| 判定 | **PASS**（附 §八 的非阻塞规格疑问：实现与 §3.2 规则 4「桶内按 x 升序」的字面顺序不一致，需负责人裁决） |

> 权限声明：本轮只读源码、规格与测试，执行命令，在 `%TEMP%\qa-parse0607` 下编写只读探针（不写入仓库），仅写入 `qa_reports/PARSE-06-round1.md` 与 `qa_reports/PARSE-07-round1.md`。未修改任何源码、测试断言、schema、夹具或规格文件。

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 定向用例 1 passed；验收方另用打乱形状树顺序的 2×2 合成 PPTX 独立复现，实际顺序为左上 `#0`、右上 `#1`、左下 `#2`、右下 `#3`，两行中心分别落在桶 1 / 桶 7（§六 AC1）。 |
| AC2 | PASS | 定向用例 3 passed；单标题 `order=0`、正文 `order=1`；双标题（正文先出现在形状树）占 `0`/`1`、正文 `2`；无标题页无伪标题；独立探针逐页输出与之一致（§六 AC2）。 |
| AC3 | PASS | 定向用例 1 passed；右侧框先出现在形状树时，仍为左 `#0`、右 `#1`；独立探针复现同一结果（§六 AC3）。 |
| AC4 | PASS | 定向用例 3 passed；6 个合成夹具共 11 页逐页可读 order 与 `0..n-1` 完全相等，空页 `[]`、仅备注页可读 `[]` 且备注 `order=-1`；独立探针 11 页 `mismatches=0`（§六 AC4）。 |

> 总判定规则：全部 AC 为 PASS 且附加检查（`pnpm verify` 退出码 0、包边界 0 违规、无 schema 破坏、无密钥）全过 → `PASS`。§八 记录的规则 4 字面偏差没有被现有 AC 覆盖，故不改变 AC 判定，但需负责人裁决（详见 §八 与 §五）。

## 三、通过 / 失败原因

全部 AC 达成，无 FAIL / BLOCKED。

- **AC1**：`applyReadingOrder` 按 `bucket = floor(yCenter × 12)` 分桶，桶内同一视觉行的左右块用并查集合并后按 `x0` 升序。独立探针把 4 个文本框按「左下、右上、左上、右下」写入形状树，解析后仍得到左上→右上→左下→右下，说明顺序来自几何而非输入顺序。
- **AC2**：标题（`role='title'`）整体排在前缀，多个标题之间按视觉位置排序；正文组随后。双标题用例把正文放在形状树第一个，输出仍为标题 `0`/`1`、正文 `2`。
- **AC3**：同一 y 的左右两框即使右侧先出现，左框 `order` 更小。
- **AC4**：可阅读块（`kind !== 'note'`）的 `order` 恰为 `0..n-1`，备注保持 `order=-1` 且不参与编号。

**覆盖充分性判断（不只看文件名）**：新测试确实通过 `buildPptx` 构造了带实际 EMU 坐标的 PPTX 再走 `parsePptx`，不是只调用排序函数，覆盖是真实的。但存在三处不足，已在下文标注：

1. AC1 的主用例输入顺序本身就是「左上、右上、左下、右下」，即使实现完全按输入顺序返回也会通过；真正能发现「按几何排序」的是同 describe 下第 2 个用例与验收方探针（打乱输入顺序）。
2. AC2 的单标题/无标题用例同样输入顺序与期望一致，强度偏弱；双标题用例把正文放前面，强度足够。
3. §3.2 规则 4 的「y 重叠 > 60%」边界（60% 与 61%）无用例；「同桶不同视觉行」的字面 x 排序与实现的 y 优先排序冲突（见 §八），无任何测试覆盖该差异。

## 四、复现步骤

> 环境：Windows 11 / PowerShell 7 / Node 22 / pnpm 11。以下命令逐条可复制执行。

```powershell
# 0) 确认基线与待验收工作区
cd H:\ExamGraph
git rev-parse HEAD
git status --porcelain

# 1) AC1：同高双栏 + 跨桶
cd H:\ExamGraph\packages\docparse
pnpm exec vitest run src/__tests__/pptx-reading-order.test.ts -t "两行两列按视觉行从左到右"

# 2) AC1 独立探针（构造打乱输入顺序的 2×2 PPTX，并打印同桶异行顺序）
cd H:\ExamGraph
$env:NO_COLOR='1'
pnpm exec tsx "$env:TEMP\qa-parse0607\probe-ac1.ts"

# 3) AC2：单标题 / 双标题 / 无标题
cd H:\ExamGraph\packages\docparse
pnpm exec vitest run src/__tests__/pptx-reading-order.test.ts -t "标题前缀"
cd H:\ExamGraph
pnpm exec tsx "$env:TEMP\qa-parse0607\probe-ac2.ts"

# 4) AC3：同高左右文本框
cd H:\ExamGraph\packages\docparse
pnpm exec vitest run src/__tests__/pptx-reading-order.test.ts -t "同高左右文本框"
cd H:\ExamGraph
pnpm exec tsx "$env:TEMP\qa-parse0607\probe-ac3.ts"

# 5) AC4：全夹具 order 连续 / 空页 / 仅备注
cd H:\ExamGraph\packages\docparse
pnpm exec vitest run src/__tests__/pptx-reading-order.test.ts -t "可阅读块 order 连续"
cd H:\ExamGraph
pnpm exec tsx "$env:TEMP\qa-parse0607\probe-ac4.ts"

# 6) 共同基线全量检查
pnpm verify
```

**复现稳定性**：AC1–AC4 每次必现通过（本报告中的定向用例与探针各执行 2 次，结果一致）。

**最小复现数据**：`packages/docparse/src/testing/fixtures.ts` 的 6 个合成规格 + `probe-ac1.ts` 中内联的 2×2 布局；无需真实样本。

**只读探针脚本**（验收方本轮编写，位于 `%TEMP%\qa-parse0607\`，不写入仓库）：

- `probe-ac1.ts`：打乱输入顺序的 2×2 布局 + 同桶异行布局，直接 `buildPptx` → `parsePptx` 打印 `order/bbox`。
- `probe-ac2.ts`：单标题（`minimalSpec`）、双标题、无标题三页。
- `probe-ac3.ts`：右侧先入树的两框。
- `probe-ac4.ts`：遍历 `ALL_SPECS` 逐页对 `0..n-1` 比对，另测空页/仅备注页。

## 五、解决方案

**AC1–AC4 无行为修复需求。**

需负责人裁决的非 AC 事项（详见 §八）：

- **方案 A（按规格字面修）**：把 `packages/docparse/src/pptx/reading-order.ts` 的 `compareVisual` 由 `bucket → yCenter → x0 → index` 改为 `bucket → x0 → yCenter → index`。回归风险：同桶内上下错位的文本会改为「先左后上」，可能改变真实课件的口播顺序；需复跑 AC1、AC3 及 PARSE-03/PARSE-04 的既有用例。
- **方案 B（修订规格/裁决记录）**：维持当前「同桶内先 y 中心再 x」的行为，在 `AGENTS.md` §9 增加一条已裁决项，并补一条「同一桶内两个不同视觉行」的守卫用例，避免后续被误改。
- **补充测试建议（无论选 A 还是 B）**：给 AC1 的主用例改为打乱输入顺序（如验收方探针的 `左下、右上、左上、右下`），并补 60%/61% y 重叠边界用例。

## 六、证据附录

### AC1

**执行命令 1（定向用例）**

```powershell
cd H:\ExamGraph\packages\docparse; $env:NO_COLOR='1'; pnpm exec vitest run src/__tests__/pptx-reading-order.test.ts -t "两行两列按视觉行从左到右"
```

**真实输出 1**

```text

 RUN  v5.1.2 H:/ExamGraph/packages/docparse

 ✓ src/__tests__/pptx-reading-order.test.ts (11 tests | 10 skipped) 18ms

 Test Files  1 passed (1)
      Tests  1 passed | 10 skipped (11)
   Start at  01:00:18
   Duration  554ms (import 67%, transform 21%, tests 7%, worker 4%)
```

**执行命令 2（独立探针：打乱形状树顺序）**

```powershell
cd H:\ExamGraph; pnpm exec tsx "$env:TEMP\qa-parse0607\probe-ac1.ts"
```

**真实输出 2**

```text
=== 两行两列（左上/右上/左下/右下）===
#0 sp4 "左上" bbox=(0.0410,0.0729,0.3691,0.1896)
#1 sp3 "右上" bbox=(0.5331,0.0729,0.8612,0.1896)
#2 sp2 "左下" bbox=(0.0410,0.5833,0.3691,0.6999)
#3 sp5 "右下" bbox=(0.5331,0.5833,0.8612,0.6999)

=== 同一桶内两个不同视觉行（x小但y低 vs x大但y高）===
#0 sp3 "X大Y高" bbox=(0.6000,0.0108,0.9281,0.0692)
#1 sp2 "X小Y低" bbox=(0.1000,0.0508,0.4281,0.1092)
```

**判定**：AC1 PASS。4 个框按「左下、右上、左上、右下」写入形状树仍输出左上→右上→左下→右下；两行 y 中心分别为 `(500000+1300000)/2=900000`（÷6858000=0.1312→桶 1）与 `(4000000+4800000)/2=4400000`（0.6416→桶 7），满足「每行同桶、不同行不同桶」。

### AC2

**执行命令 1（定向用例）**

```powershell
cd H:\ExamGraph\packages\docparse; $env:NO_COLOR='1'; pnpm exec vitest run src/__tests__/pptx-reading-order.test.ts -t "标题前缀"
```

**真实输出 1**

```text

 RUN  v5.1.2 H:/ExamGraph/packages/docparse

 ✓ src/__tests__/pptx-reading-order.test.ts (11 tests | 8 skipped) 28ms

 Test Files  1 passed (1)
      Tests  3 passed | 8 skipped (11)
   Start at  01:00:20
   Duration  580ms (import 65%, transform 20%, tests 10%, worker 4%)
```

**执行命令 2（独立探针：三类页逐块打印 role/order）**

```powershell
cd H:\ExamGraph; pnpm exec tsx "$env:TEMP\qa-parse0607\probe-ac2.ts"
```

**真实输出 2**

```text
=== 单标题页（minimalSpec：标题+正文+备注）===
#-1 note!sp2 role=note "这一页要强调前缀长度与主机数的关系。"
#0 sp2 role=title "计算机网络：子网划分"
#1 sp3 role=body "CIDR 表示法 / 前缀长度决定网络位数"

=== 双标题页（正文先出现在形状树里，两个 title 占位符）===
#0 sp2 role=title "标题一"
#1 sp3 role=title "标题二"
#2 sp4 role=body "正文"

=== 无标题页（两个普通文本框，18pt，面积 3.8%）===
#0 sp2 role=body "甲"
#1 sp3 role=body "乙"
```

**判定**：AC2 PASS。单标题 `0`、正文 `1`；双标题占 `0`/`1`、正文 `2`；无标题页无 `role=title`。备注 `-1` 不进入正文序列。

### AC3

**执行命令 1（定向用例）**

```powershell
cd H:\ExamGraph\packages\docparse; $env:NO_COLOR='1'; pnpm exec vitest run src/__tests__/pptx-reading-order.test.ts -t "同高左右文本框"
```

**真实输出 1**

```text

 RUN  v5.1.2 H:/ExamGraph/packages/docparse

 ✓ src/__tests__/pptx-reading-order.test.ts (11 tests | 10 skipped) 17ms

 Test Files  1 passed (1)
      Tests  1 passed | 10 skipped (11)
   Start at  01:00:22
   Duration  570ms (import 69%, transform 20%, tests 7%, worker 4%)
```

**执行命令 2（独立探针：右侧先入树）**

```powershell
cd H:\ExamGraph; pnpm exec tsx "$env:TEMP\qa-parse0607\probe-ac3.ts"
```

**真实输出 2**

```text
#0 sp3 "左" bbox=(0.0688,0.4374,0.3968,0.5541)
#1 sp2 "右" bbox=(0.5741,0.4374,0.9022,0.5541)
```

**判定**：AC3 PASS。左右框 y 区间完全相同（0.4374–0.5541），右框虽先出现在形状树，仍排在 `#1`，左框 `order=0`。

### AC4

**执行命令 1（定向用例）**

```powershell
cd H:\ExamGraph\packages\docparse; $env:NO_COLOR='1'; pnpm exec vitest run src/__tests__/pptx-reading-order.test.ts -t "可阅读块 order 连续"
```

**真实输出 1**

```text

 RUN  v5.1.2 H:/ExamGraph/packages/docparse

 ✓ src/__tests__/pptx-reading-order.test.ts (11 tests | 8 skipped) 73ms

 Test Files  1 passed (1)
      Tests  3 passed | 8 skipped (11)
   Start at  01:00:23
   Duration  614ms (import 57%, tests 23%, transform 17%, worker 3%)
```

**执行命令 2（独立探针：逐页与 0..n-1 比对）**

```powershell
cd H:\ExamGraph; pnpm exec tsx "$env:TEMP\qa-parse0607\probe-ac4.ts"
```

**真实输出 2**

```text
minimal p1: readable=[0,1] expected=[0,1] ok=true noteOrders=[-1]
out-of-order p1: readable=[0] expected=[0] ok=true noteOrders=[]
out-of-order p2: readable=[0] expected=[0] ok=true noteOrders=[]
out-of-order p3: readable=[0] expected=[0] ok=true noteOrders=[]
mixed-shapes p1: readable=[0,1,2,3,4,5,6,7,8,9,10,11,12,13] expected=[0,1,2,3,4,5,6,7,8,9,10,11,12,13] ok=true noteOrders=[-1]
mixed-shapes p2: readable=[0,1,2,3,4] expected=[0,1,2,3,4] ok=true noteOrders=[]
notes-heavy p1: readable=[0,1] expected=[0,1] ok=true noteOrders=[-1]
notes-heavy p2: readable=[0,1] expected=[0,1] ok=true noteOrders=[-1]
notes-heavy p3: readable=[0,1] expected=[0,1] ok=true noteOrders=[-1]
empty-slide p1: readable=[] expected=[] ok=true noteOrders=[]
cjk-fonts p1: readable=[0,1,2,3,4,5,6,7,8,9,10] expected=[0,1,2,3,4,5,6,7,8,9,10] ok=true noteOrders=[-1]
TOTAL pages=11 mismatches=0
空页: blocks=0 readableOrders=[]
仅备注页: blocks=1 readableOrders=[] noteOrders=[-1]
```

**判定**：AC4 PASS。11 页逐页 `0..n-1` 无空洞无重复；空页与仅备注页可读集合为空；备注恒为 `-1`。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | **PASS** | 2026-12-10 00:58 在共同基线重跑：`VERIFY_EXITCODE=0`。完整日志 `C:\Users\lx8nb\AppData\Local\Temp\qa-parse0607\verify-round1.log`。关键行：`$ eslint .`（无输出，链继续）、9 个 workspace `typecheck: Done`、`packages/docparse test:  Test Files  10 passed (10)` / `Tests  115 passed (115)`、根级 `Test Files  5 passed (5)` / `Tests  50 passed (50)`、`合计：43 个文件，0 处违规（允许范围：0）`、`PASS  根 tsconfig 无错误`、四种严格模式反例 `PASS`。 |
| 本 feature 的公开契约 | PASS | 未改 `DocBlock`/`DocPage` 字段；`reading-order.ts` 经 `packages/docparse/src/index.ts` 导出 `READING_BUCKET_COUNT` / `applyReadingOrder`；`check:boundaries` 扫描 docparse 28 个源文件 0 违规。 |
| 无密钥入库 | PASS | 对 10 个新增/修改文件做 `api[_-]?key|secret|password|passwd|token=|PRIVATE KEY` 扫描，`NO_SECRET_SCAN_DONE`（无命中）。 |
| 基线与越界核对 | 一致 | 验收前后 `git status --porcelain` 为同一份 10 项清单；本轮只新增两份 QA 报告与 `%TEMP%` 探针。 |

## 八、规格疑问（非阻塞，需负责人裁决）

1. **「桶内按 x 升序」与实现的「桶内先 y 中心再 x」不一致**
   - 规格：`examgraph.md` §3.2 规则 4 原文「桶内按 x 升序；若两块的 y 重叠超过 60% 且 x 区间不重叠，视为同一视觉行，合并为同一桶」。
   - 实现：`packages/docparse/src/pptx/reading-order.ts:71-73` 的 `compareVisual` 为 `bucket → yCenter → x0 → index`。
   - 复现（本报告 §六 AC1 第二段）：同桶（y 中心 0.04 与 0.08 均落在桶 0）、x 分别为 0.6 与 0.1 的两块，实际输出 `#0 sp3 "X大Y高"`、`#1 sp2 "X小Y低"`；按规格字面应为 x 小的 `sp2` 先。
   - 影响：同桶内上下错位的多行文本，口播/抽取顺序会与规格字面不同；现有 AC1–AC4 均未覆盖该情形。
   - 建议：方案 A（改 `compareVisual`）或方案 B（在 `AGENTS.md` §9 记录裁决并补守卫），见 §五。需裁决方：项目负责人。
2. **测试强度**：AC1/AC2 的主用例输入顺序与期望顺序一致，无法单独证明「按几何排序」。建议把主用例的输入顺序打乱（验收方探针已给出可直接采用的形状顺序），并不把探针结果当作对实现的额外要求。
3. **规则 1 的字号分支**：`§3.2` 规则 1 还包含「字号 = 页内最大且面积占比 > 8%」的标题推断，该逻辑在 `shapes.ts` 的 `inferRoles`（PARSE-03 产物）。本 feature 的阅读顺序只消费 `role`，本轮未单独验证字号标题与分桶的交互；不属本 AC 范围，记录备查。

## 九、结论摘要

PARSE-06 round 1 的 AC1–AC4 全部 PASS，证据来自定向用例与不经过测试代码的独立探针；`pnpm verify` 退出码 0。唯一需要负责人拍板的是：实现把「同桶内」排序做成先 y 中心再 x，与 §3.2 规则 4 的字面「桶内按 x 升序」不一致（现有 AC 未覆盖）。裁决为「按规格改」时复跑 AC1、AC3 及 PARSE-03/04；裁决为「保留现状」时请在 `AGENTS.md` §9 记录并补一条守卫。
