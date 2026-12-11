# 验收报告 · PARSE-06

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | PARSE-06 |
| feature_title | 按文档 §3.2 的五条规则确定性推断阅读顺序，供后续抽取与 TTS 口播稿使用。 |
| 轮次 | round 2 |
| **本期项目进展日期** | **2026-12-10 / T3**（`feature_list.json` 的 `day: "T3"`；本次验收命令实际执行于 2026-12-10 01:15–01:19） |
| 报告生成时间 | 2026-12-10 01:22 |
| 代码基线 | `05fbe87285ce6e9da7eeefcef3a2fe3d74b82abe`（HEAD）+ **未提交工作区变更**：新增 `packages/docparse/src/pptx/reading-order.ts`、`packages/docparse/src/pptx/normalize.ts`、`packages/docparse/src/mismatch.ts`、`packages/docparse/src/__tests__/{pptx-reading-order,pptx-normalize,mismatch}.test.ts`、`scripts/parse07-real-samples.test.ts`；修改 `packages/docparse/src/index.ts`、`packages/docparse/src/pptx/parse.ts`、`packages/docparse/src/pptx/shapes.ts`。验收前后 `git status --porcelain` 为同一份 12 项清单（本报告写入后仅多出两份 round 2 报告）。 |
| 验收方 | qa-parse-06-07-round2（独立子代理，全新上下文，未参与实现） |
| 判定 | **PASS** |

> 权限声明：本轮只读源码、规格、测试与夹具，执行命令，在 `%TEMP%\qa-parse0607-round2` 下编写只读探针（不写入仓库），仅新增 `qa_reports/PARSE-06-round2.md` 与 `qa_reports/PARSE-07-round2.md`。未修改任何源码、测试断言、夹具、schema 或规格文件。

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 定向用例 `1 passed`；独立探针用打乱形状树顺序的 2×2 布局得到左上 `#0`、右上 `#1`、左下 `#2`、右下 `#3`，两行 y 中心分别落在桶 1 与桶 7（§六 AC1）。 |
| AC2 | PASS | 定向用例 `3 passed`；单标题 `order=0`、正文 `1`；双标题（正文先入树）占 `0`/`1`、正文 `2`；无标题页无伪标题；探针逐块一致（§六 AC2）。 |
| AC3 | PASS | 定向用例 `1 passed`；右侧框先入树仍为左 `#0`、右 `#1`；探针复现同一结果（§六 AC3）。 |
| AC4 | PASS | 定向用例 `3 passed`；6 个合成夹具 11 页逐页可读 order 与 `0..n-1` 完全相等，空页 `[]`、仅备注页可读 `[]` 且备注 `order=-1`、多标题页 `0/1/2`（§六 AC4）。 |

> 总判定规则：全部 AC 为 PASS 且附加检查（`pnpm verify` 退出码 0、包边界 0 违规、无 schema 破坏、无密钥）全过 → `PASS`。

## 三、通过 / 失败原因

全部 AC 达成，无 FAIL / BLOCKED。

- **AC1**：`applyReadingOrder` 以 `bucket = clamp(floor(yCenter × 12))` 分桶，桶内以 `x0` 升序；`y 重叠 >60% 且 x 区间不重叠` 的块用并查集合并为同一视觉行后按 `x0` 升序。探针把 4 个文本框按「左下、右上、右下、左上」写入形状树，解析后仍为左上→右上→左下→右下，证明顺序来自几何而非输入顺序。
- **AC2**：`role='title'` 的块整体作为序列前缀，多个标题之间按视觉位置排序；正文组随后。双标题用例把正文放形状树首位，输出仍为标题 `0`/`1`、正文 `2`。
- **AC3**：同 y 的左右两框即使右侧先出现，左框 `order` 更小（同一视觉行合并后按 x）。
- **AC4**：可阅读块（`kind !== 'note'`）的 `order` 恰为 `0..n-1`；备注保持 `order=-1` 且不参与编号；空页无可阅读块。

**任务覆盖（`feature_list.json` tasks）**：① title 排最前 —— AC2 探针；② 排除备注后按 y 中心分桶（桶高 1/12）—— AC1/AC4 探针给出 bucket 号；③ 桶内 x 升序、y 重叠 >60% 且 x 不重叠合并为视觉行 —— AC1b/AC1c/AC1d 探针；④ 组合形状展开后参与排序 —— 见 §六「补充：规则 5」，`mixed-shapes` 第 2 页组合内 `sp6`/`sp7` 按坐标参与排序；⑤ 连续整数 order —— AC4。

**覆盖充分性判断（不只看文件名）**

- 强项：`pptx-reading-order.test.ts` 经 `buildPptx` 构造真实 EMU 坐标并走 `parsePptx`，不是只调纯函数。AC1 主用例的输入顺序已被打乱（左下、右上、右下、左上），能区分「按几何排序」与「按输入顺序返回」；AC3 用例把右框放在前面；另新增「同桶不同视觉行按 x」与「y 重叠 59% 不合并 / 61% 合并」两条用例，正对应 §3.2 规则 4。
- 不足 1：y 重叠「恰好 60%」没有用例（现有为 59%/61% 两侧），注释说明是为规避归一化浮点误差。属可接受的边界取舍，但严格字面「超过 60%」的等值点未被机器钉住。
- 不足 2：AC2 的「单标题」「无标题」用例输入顺序与期望顺序一致，单独看强度偏弱；「双标题」用例把正文放在最前，强度足够。验收方探针另行覆盖三类页面，结论一致。
- 不足 3：AC4 的多标题页面只在 AC2 用例中以逐块断言形式出现（`[0,1]` 与正文 `2`），没有单独一条「多标题页 order 序列 == 0..n-1」的集合断言；验收方探针已补做（§六 AC4）。

## 四、复现步骤

> 环境：Windows 11 / PowerShell 7 / Node 22 / pnpm 11。以下命令逐条可复制执行。

```powershell
# 0) 确认基线与待验收工作区
cd H:\ExamGraph
git rev-parse HEAD
git status --porcelain

# 1) AC1：同高双栏 + 跨桶
cd H:\ExamGraph\packages\docparse
$env:NO_COLOR='1'
pnpm exec vitest run src/__tests__/pptx-reading-order.test.ts -t "两行两列按视觉行从左到右"

# 2) AC2：单标题 / 双标题 / 无标题
pnpm exec vitest run src/__tests__/pptx-reading-order.test.ts -t "标题前缀"

# 3) AC3：同高左右文本框
pnpm exec vitest run src/__tests__/pptx-reading-order.test.ts -t "同高左右文本框"

# 4) AC4：全夹具 order 连续 / 空页 / 仅备注
pnpm exec vitest run src/__tests__/pptx-reading-order.test.ts -t "可阅读块 order 连续"

# 5) 同批次全量检查（PARSE-06 与 PARSE-07 共用，原文见本报告 §七）
cd H:\ExamGraph
pnpm verify
```

**独立探针（补充证据）**：本轮探针位于 `%TEMP%\qa-parse0607-round2\probe-order.mts`，是临时只读脚本，不随仓库交付。其构造方式在 §六 中逐例给出了 EMU 坐标（`shapes.textBox(id, 文本, x, y)`，默认 `cx=4000000`、`cy=800000`，页宽 12192000、页高 6858000）与期望输出，按相同坐标用 `buildPptx` + `parsePptx` 即可复现。核心 AC 不依赖探针，§六 中每条 AC 的仓库内用例命令均可独立复跑。

**复现稳定性**：AC1–AC4 每次必现通过（定向用例与探针各执行 2 次，结果一致）。

**最小复现数据**：`packages/docparse/src/testing/fixtures.ts` 的 6 个合成规格（11 页）；2×2 与同桶异行布局由 §六 给出的 EMU 坐标内联构造，无需真实样本。

## 五、解决方案

**AC1–AC4 无行为修复需求。**

非阻塞事项的处理建议：

- **把「桶内 x 优先」的裁决写进 `AGENTS.md` §9**：现行实现与 `docs/handoff.md` §十一「PARSE-03 AC4 空页」行的口径「PARSE-06 按 y 分桶、桶内 x」一致，但 `AGENTS.md` §9 的已裁决表没有这一条。建议补一行，并保留 `pptx-reading-order.test.ts` 中「同一桶内不同视觉行仍按 x 升序」的守卫，防止后续被改回 y 优先。
- **60% 等值点的处理**：若负责人要求机器钉住「恰好 60%」，建议改为整数 EMU 比较（如 `overlap × 5 > smallerHeight × 3`）避免浮点误差，再补 `60%` 用例；当前 59%/61% 已能覆盖「超过才合并」的方向性。
- **回归风险**：阅读顺序影响抽取与 TTS 口播顺序；若后续修改 `reading-order.ts`，需复跑本报告 AC1–AC4、`pptx-reading-order.test.ts` 全文件，以及 PARSE-03/04 的块产出用例。

## 六、证据附录

### AC1

**执行命令 1（仓库内定向用例）**

```powershell
cd H:\ExamGraph\packages\docparse; $env:NO_COLOR='1'; pnpm exec vitest run src/__tests__/pptx-reading-order.test.ts -t "两行两列按视觉行从左到右"
```

**真实输出 1**

```text

 RUN  v5.1.2 H:/ExamGraph/packages/docparse

 ✓ src/__tests__/pptx-reading-order.test.ts (13 tests | 12 skipped) 22ms

 Test Files  1 passed (1)
      Tests  1 passed | 12 skipped (13)
   Start at  01:15:50
   Duration  714ms (import 67%, transform 21%, tests 6%, worker 5%)

```

**执行命令 2（独立探针：打乱形状树顺序的 2×2，并打印桶号；另含同桶异行与 59%/61% 边界）**

```powershell
cd H:\ExamGraph; $env:NO_COLOR='1'; pnpm exec tsx "$env:TEMP\qa-parse0607-round2\probe-order.mts" ac1
```

构造：左上 `(x=500000, y=500000)`、右上 `(6500000, 500000)`、左下 `(500000, 4000000)`、右下 `(6500000, 4000000)`，文本框 `cx=4000000, cy=800000`；写入形状树的顺序为左下、右上、右下、左上。

**真实输出 2**

```text
READING_BUCKET_COUNT=12 probe=ac1
=== AC1 两行两列（输入顺序：左下、右上、右下、左上） ===
p1 order= 0 id=sp2 kind=text role=body x0=0.0410 yc=0.1312 bucket=1 bbox={"x0":0.04101049868766404,"y0":0.07290755322251385,"x1":0.3690944881889764,"y1":0.189559638378536} text="左上"
p1 order= 1 id=sp3 kind=text role=body x0=0.5331 yc=0.1312 bucket=1 bbox={"x0":0.5331364829396326,"y0":0.07290755322251385,"x1":0.8612204724409449,"y1":0.189559638378536} text="右上"
p1 order= 2 id=sp4 kind=text role=body x0=0.0410 yc=0.6416 bucket=7 bbox={"x0":0.04101049868766404,"y0":0.5832604257801108,"x1":0.3690944881889764,"y1":0.6999125109361329} text="左下"
p1 order= 3 id=sp5 kind=text role=body x0=0.5331 yc=0.6416 bucket=7 bbox={"x0":0.5331364829396326,"y0":0.5832604257801108,"x1":0.8612204724409449,"y1":0.6999125109361329} text="右下"
=== AC1b 同桶不同视觉行（x小y低 vs x大y高） ===
p1 order= 0 id=sp3 kind=text role=body x0=0.0820 yc=0.1531 bucket=1 bbox={"x0":0.08202099737532809,"y0":0.094779819189268,"x1":0.41010498687664043,"y1":0.21143190434529016} text="x小y低"
p1 order= 1 id=sp2 kind=text role=body x0=0.5741 yc=0.0875 bucket=1 bbox={"x0":0.5741469816272966,"y0":0.029163021289005542,"x1":0.902230971128609,"y1":0.1458151064450277} text="x大y高"
=== AC1c y 重叠 59%（不合并，应 上→下） ===
p1 order= 0 id=sp2 kind=text role=body x0=0.5741 yc=0.0583 bucket=0 bbox={"x0":0.5741469816272966,"y0":0,"x1":0.902230971128609,"y1":0.11665208515602217} text="上"
p1 order= 1 id=sp3 kind=text role=body x0=0.0820 yc=0.1062 bucket=1 bbox={"x0":0.08202099737532809,"y0":0.04782735491396909,"x1":0.41010498687664043,"y1":0.16447944006999124} text="下"
=== AC1d y 重叠 61%（合并，应 下→上，按 x） ===
p1 order= 0 id=sp3 kind=text role=body x0=0.0820 yc=0.1038 bucket=1 bbox={"x0":0.08202099737532809,"y0":0.045494313210848646,"x1":0.41010498687664043,"y1":0.1621463983668708} text="下"
p1 order= 1 id=sp2 kind=text role=body x0=0.5741 yc=0.0583 bucket=0 bbox={"x0":0.5741469816272966,"y0":0,"x1":0.902230971128609,"y1":0.11665208515602217} text="上"
```

**判定**：AC1 PASS。两行 y 中心 `(500000+1300000)/2=900000 → 0.1312`（桶 1）与 `(4000000+4800000)/2=4400000 → 0.6416`（桶 7），满足「每行同桶、不同行不同桶」；输出顺序为左上→右上→左下→右下（视觉行内按 x，跨桶按 y）。AC1b 证明同桶内不同视觉行按 x 优先；AC1c/AC1d 证明 y 重叠 59% 不合并、61% 合并。

### AC2

**执行命令 1（仓库内定向用例）**

```powershell
cd H:\ExamGraph\packages\docparse; $env:NO_COLOR='1'; pnpm exec vitest run src/__tests__/pptx-reading-order.test.ts -t "标题前缀"
```

**真实输出 1**

```text

 RUN  v5.1.2 H:/ExamGraph/packages/docparse

 ✓ src/__tests__/pptx-reading-order.test.ts (13 tests | 10 skipped) 34ms

 Test Files  1 passed (1)
      Tests  3 passed | 10 skipped (13)
   Start at  01:15:50
   Duration  730ms (import 67%, transform 20%, tests 10%, worker 4%)

```

**执行命令 2（独立探针：单标题 / 双标题 / 无标题三类页）**

```powershell
cd H:\ExamGraph; $env:NO_COLOR='1'; pnpm exec tsx "$env:TEMP\qa-parse0607-round2\probe-order.mts" ac2
```

**真实输出 2**

```text
READING_BUCKET_COUNT=12 probe=ac2
=== AC2a 单标题（minimalSpec） ===
p1 order=-1 id=note!sp2 kind=note role=note x0=n/a yc=n/a bucket=n/a bbox=none text="这一页要强调前缀长度与主机数的关系。"
p1 order= 0 id=sp2 kind=text role=title x0=0.0688 yc=0.1499 bucket=1 bbox={"x0":0.06875,"y0":0.05324074074074074,"x1":0.93125,"y1":0.246527850685331} text="计算机网络：子网划分"
p1 order= 1 id=sp3 kind=text role=body x0=0.0688 yc=0.5834 bucket=7 bbox={"x0":0.06875,"y0":0.2662037037037037,"x1":0.93125,"y1":0.9006945173519977} text="CIDR 表示法\n前缀长度决定网络位数"
=== AC2b 双标题（正文先入树） ===
p1 order= 0 id=sp2 kind=text role=title x0=0.0688 yc=0.1499 bucket=1 bbox={"x0":0.06875,"y0":0.05324074074074074,"x1":0.93125,"y1":0.246527850685331} text="标题一"
p1 order= 1 id=sp3 kind=text role=title x0=0.0688 yc=0.1499 bucket=1 bbox={"x0":0.06875,"y0":0.05324074074074074,"x1":0.93125,"y1":0.246527850685331} text="标题二"
p1 order= 2 id=sp4 kind=text role=body x0=0.0688 yc=0.5834 bucket=7 bbox={"x0":0.06875,"y0":0.2662037037037037,"x1":0.93125,"y1":0.9006945173519977} text="正文先出现在形状树里"
=== AC2c 无标题 ===
p1 order= 0 id=sp2 kind=text role=body x0=0.0410 yc=0.1312 bucket=1 bbox={"x0":0.04101049868766404,"y0":0.07290755322251385,"x1":0.3690944881889764,"y1":0.189559638378536} text="甲"
p1 order= 1 id=sp3 kind=text role=body x0=0.0410 yc=0.3500 bucket=4 bbox={"x0":0.04101049868766404,"y0":0.2916302128900554,"x1":0.3690944881889764,"y1":0.4082822980460776} text="乙"
```

**判定**：AC2 PASS。单标题 `order=0`、正文 `1`；双标题占 `0`/`1`，正文（形状树中先出现）排 `2`；无标题页没有 `role=title`。

### AC3

**执行命令 1（仓库内定向用例）**

```powershell
cd H:\ExamGraph\packages\docparse; $env:NO_COLOR='1'; pnpm exec vitest run src/__tests__/pptx-reading-order.test.ts -t "同高左右文本框"
```

**真实输出 1**

```text

 RUN  v5.1.2 H:/ExamGraph/packages/docparse

 ✓ src/__tests__/pptx-reading-order.test.ts (13 tests | 12 skipped) 18ms

 Test Files  1 passed (1)
      Tests  1 passed | 12 skipped (13)
   Start at  01:15:52
   Duration  637ms (import 69%, transform 21%, tests 6%, worker 5%)

```

**执行命令 2（独立探针：右侧文本框先入树）**

```powershell
cd H:\ExamGraph; $env:NO_COLOR='1'; pnpm exec tsx "$env:TEMP\qa-parse0607-round2\probe-order.mts" ac3
```

**真实输出 2**

```text
READING_BUCKET_COUNT=12 probe=ac3
=== AC3 同高左右（右先入树） ===
p1 order= 0 id=sp3 kind=text role=body x0=0.0688 yc=0.4958 bucket=5 bbox={"x0":0.06875,"y0":0.4374453193350831,"x1":0.3968339895013123,"y1":0.5540974044911052} text="左"
p1 order= 1 id=sp2 kind=text role=body x0=0.5741 yc=0.4958 bucket=5 bbox={"x0":0.5741469816272966,"y0":0.4374453193350831,"x1":0.902230971128609,"y1":0.5540974044911052} text="右"
```

**判定**：AC3 PASS。左右框 y 区间完全相同（0.4374–0.5541，同一桶 5），右框虽先出现在形状树，仍排 `#1`，左框 `order=0`。

### AC4

**执行命令 1（仓库内定向用例）**

```powershell
cd H:\ExamGraph\packages\docparse; $env:NO_COLOR='1'; pnpm exec vitest run src/__tests__/pptx-reading-order.test.ts -t "可阅读块 order 连续"
```

**真实输出 1**

```text

 RUN  v5.1.2 H:/ExamGraph/packages/docparse

 ✓ src/__tests__/pptx-reading-order.test.ts (13 tests | 10 skipped) 73ms

 Test Files  1 passed (1)
      Tests  3 passed | 10 skipped (13)
   Start at  01:15:52
   Duration  693ms (import 58%, tests 21%, transform 18%, worker 4%)

```

**执行命令 2（独立探针：6 夹具逐页比对 + 空页 / 仅备注 / 多标题 / 备注页）**

```powershell
cd H:\ExamGraph; $env:NO_COLOR='1'; pnpm exec tsx "$env:TEMP\qa-parse0607-round2\probe-order.mts" ac4
```

**真实输出 2**

```text
READING_BUCKET_COUNT=12 probe=ac4
AC4 fixtures pages=11 mismatches=0
=== AC4 空页 ===
=== AC4 仅备注页 ===
p1 order=-1 id=note!sp2 kind=note role=note x0=n/a yc=n/a bucket=n/a bbox=none text="只有备注"
=== AC4 多标题页 ===
p1 order= 0 id=sp2 kind=text role=title x0=0.0688 yc=0.1499 bucket=1 bbox={"x0":0.06875,"y0":0.05324074074074074,"x1":0.93125,"y1":0.246527850685331} text="标题一"
p1 order= 1 id=sp3 kind=text role=title x0=0.0688 yc=0.1499 bucket=1 bbox={"x0":0.06875,"y0":0.05324074074074074,"x1":0.93125,"y1":0.246527850685331} text="标题二"
p1 order= 2 id=sp4 kind=text role=body x0=0.0688 yc=0.5834 bucket=7 bbox={"x0":0.06875,"y0":0.2662037037037037,"x1":0.93125,"y1":0.9006945173519977} text="正文"
AC4 notes-heavy p1: readableOrders=[0,1] noteOrders=[-1]
AC4 notes-heavy p2: readableOrders=[0,1] noteOrders=[-1]
AC4 notes-heavy p3: readableOrders=[0,1] noteOrders=[-1]
```

**判定**：AC4 PASS。11 页逐页可读 order 与 `0..n-1` 完全相等（`mismatches=0`）；空页无可阅读块；仅备注页可读集合为空且备注 `order=-1`；多标题页为 `0/1/2`。

### 补充：规则 5（组合形状展开后参与排序）

**执行命令**

```powershell
cd H:\ExamGraph; $env:NO_COLOR='1'; pnpm exec tsx "$env:TEMP\qa-parse0607-round2\probe-order.mts" rule5
```

**真实输出**

```text
READING_BUCKET_COUNT=12 probe=rule5
=== 规则5 组合展开（mixed-shapes 第 2 页） ===
p2 order= 0 id=sp2 kind=text role=title x0=0.0688 yc=0.1499 bucket=1 bbox={"x0":0.06875,"y0":0.05324074074074074,"x1":0.93125,"y1":0.246527850685331} text="三次握手时序"
p2 order= 1 id=sp6 kind=text role=body x0=0.0984 yc=0.3791 bucket=4 bbox={"x0":0.0984251968503937,"y0":0.32079323417906097,"x1":0.42650918635170604,"y1":0.4374453193350831} text="客户端"
p2 order= 2 id=sp7 kind=text role=body x0=0.5741 yc=0.3791 bucket=4 bbox={"x0":0.5741469816272966,"y0":0.32079323417906097,"x1":0.902230971128609,"y1":0.4374453193350831} text="服务端"
p2 order= 3 id=sp8 kind=image role=- x0=0.1640 yc=0.6707 bucket=8 bbox={"x0":0.16404199475065617,"y0":0.5249343832020997,"x1":0.41010498687664043,"y1":0.8165645960921551} text=""
p2 order= 4 id=sp9 kind=text role=body x0=0.0688 yc=0.9447 bucket=11 bbox={"x0":0.06875,"y0":0.889472149314669,"x1":0.3968339895013123,"y1":1} text="SYN → SYN+ACK → ACK"
```

**判定**：通过（非 AC，任务 4 的证据）。组合 `sp5` 内的 `sp6`/`sp7` 以展开后的页内坐标参与排序，与图片 `sp8`、底部文本框 `sp9` 一起按桶顺序输出。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | **PASS**（退出码 0） | 2026-12-10 01:16–01:19 在共同基线执行，完整日志 `C:\Users\lx8nb\AppData\Local\Temp\qa-parse0607-round2\verify-round2.log`。原文摘录：`$ eslint .` 后无错误输出直接进入 `$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck`，9 个 workspace 均 `typecheck: Done`；`packages/docparse test:  Test Files  10 passed (10)` / `packages/docparse test:       Tests  117 passed (117)`；根级 `Test Files  5 passed (5)` / `Tests  50 passed (50)`；`[packages/docparse] 扫描 28 个源文件，命中 0 处`、`合计：43 个文件，0 处违规（允许范围：0）`；`PASS  根 tsconfig 无错误`；四种严格模式反例均 `PASS`；末行 `VERIFY_EXITCODE=0`。`packages/db` 6 条集成用例因本机未起 Postgres 而 skip（`Tests  38 passed | 6 skipped (44)`），属预期。 |
| 本 feature 的公开契约 | PASS | 未改任何 `DocBlock`/`DocPage` 字段或 schema；`packages/docparse/src/index.ts` 新增 `READING_BUCKET_COUNT` / `applyReadingOrder` 导出（附加、非破坏）；`parse.ts` 仍返回 `ParsedPresentation`。包边界 0 违规。 |
| 无密钥入库 | PASS | 对 `packages/docparse/src` 检索 `api[_-]?key|secret|password|passwd|token=|PRIVATE KEY`（不区分大小写）：`No matches found`。 |
| 基线与越界核对 | 一致 | 验收开始与 `pnpm verify` 结束后的 `git status --porcelain` 逐行比对无差异（HEAD 仍为 `05fbe87…`）；本轮只写两份 round 2 报告与 `%TEMP%` 探针。 |
| Zod schema 导出 | 不适用 | 未改 `packages/schema` 的 Zod 定义，无需 `schema:export`。 |

## 八、规格疑问（非阻塞）

1. **规则 3 与规则 4 在「跨桶合并」时的字面冲突**
   - 规格 §3.2 规则 3「桶间按 y 升序」；规则 4「y 重叠超过 60% 且 x 区间不重叠，视为同一视觉行，合并为同一桶」。
   - 实现：`reading-order.ts:81-98` 的 `sharesVisualRow` 不限制两块原本是否同桶，`applyReadingOrder` 用并查集跨桶合并后按 x 排序。§六 AC1d 中 y 重叠 61% 时，桶 1 的「下」排到了桶 0 的「上」之前。
   - 判断：这符合「合并为同一桶」的字面（合并后同桶、再按 x），不改变 AC 判定；但若负责人把规则 3 优先于规则 4，则跨桶合并需要加桶条件。
   - 建议：在 `AGENTS.md` §9 明确「视觉行合并优先于桶顺序；合并后可跨原桶号」。
2. **「y 重叠超过 60%」的分母未定义**
   - 实现按**较矮块高度**作分母（`overlap / min(height)`）。两框等高时无歧义；不等高时比「按较高块」更宽松。
   - 建议：规格补一句分母口径，并用一个不等高样本钉住。
3. **60% 等值点无用例**：见 §三「覆盖充分性」不足 1，属测试强度而非实现缺陷。

## 九、结论摘要

PARSE-06 round 2 在本基线的独立取证下 AC1–AC4 全部 PASS：2×2 打乱输入仍按几何输出左上→右上→左下→右下（桶 1/桶 7），单/双/无标题前缀正确，同高左右按 x，11 页可读 order 无空洞无重复、备注恒 `-1`。共同基线 `pnpm verify` 退出码 0。round 1 记录的「桶内先 y 后 x」与规格字面的偏差已在本基线修正为「桶内 x 优先」，与 `docs/handoff.md` §十一口径一致；建议把该裁决补进 `AGENTS.md` §9，并考虑补 60% 等值用例。
