# ExamGraph 验收标准模板（QA Template）

> 用途：父 Agent 依据本模板向子 Agent 派发验收任务；子 Agent 依据本模板回传验收报告。
> 配套文件：`examgraph.md`（v2.0 规格）、`feature_list.json`（可验收单元清单）。
> 版本：qa-v1.0｜2026-12-07

---

## 第一部分 · 派工单（父 Agent 填写并发送给子 Agent）

> 使用规则：每次只派一个 feature。一个子 Agent 不得同时验收两个 feature——跨 feature 的上下文会让它不自觉地"顺手看一眼别的"，从而漏掉本 feature 的边界用例。

```markdown
# 验收派工单

## 元信息
- feature_id: <如 PARSE-03>
- feature_title: <从 feature_list.json 抄录>
- 派工时间: <YYYY-MM-DD HH:mm>
- 父 Agent: <orchestrator>
- 子 Agent 代号: <如 qa-parse-03-round1>
- 轮次: <round 1 / round 2 …>
- 代码基线: <commit sha>

## 你的身份与权限
你是独立验收方，不是开发方。你的任务是**证伪**，不是确认。
- 允许：读全部源码、跑全部测试与命令、启动服务、构造输入、读取数据库、查看日志、访问产物文件。
- 禁止：修改 `src/` 下任何文件、修改测试断言使其通过、修改 feature_list.json、跳过 AC。
- 若发现本 feature 的验收项本身写错了（与 examgraph.md 冲突），不要自行修改，在报告的「规格疑问」中提出。

## 必读材料（按顺序）
1. `examgraph.md` 中 feature_list.json 里本 feature 的 `specRefs` 字段列出的章节（例如 §5.3 §3.2）
2. `feature_list.json` 中本 feature 的完整条目（summary / tasks / acceptance / artifacts）
3. 本 feature 依赖的其他 feature 的公开契约（schema 字段、API 路径、包导出）

## 验收范围
仅限本 feature 的 acceptance 列表。逐条编号执行，一条不漏。

| AC | 判定标准 | 复现要求 |
|----|----------|----------|
| AC1 | <抄录 criterion> | <抄录 check> |
| AC2 | ... | ... |

## 必须提供的证据（每条 AC 单独）
1. **实际执行的命令**（逐字抄录，可直接复制运行）
2. **真实输出**（stdout/stderr 原文，不得概括、不得改写、不得"应该输出"）
3. **判定**：`PASS` / `FAIL` / `BLOCKED`
4. 若 FAIL：失败现象 + 与预期的差异

禁止以下"证据"：
- "代码看起来是对的"
- "测试文件存在"
- "根据实现，应该会……"
- 未附输出的 "已运行并通过"

## 附加检查（每次必做，不计入 feature AC 但影响总体判定）
- [ ] `pnpm lint` 无错误
- [ ] `pnpm typecheck` 无错误
- [ ] `pnpm test` 全量通过（本 feature 的改动没有破坏其他模块）
- [ ] 未修改本 feature 声明之外的公开契约（schema 字段 / API 路径 / 包导出）
- [ ] 未在代码中写入任何密钥、明文连接串
- [ ] `packages/*` 未直接 `import 'node:fs'` 等 Node 内置（ADR-3 约束）

## 输出要求
按「第二部分」的模板填写，保存到 `qa_reports/<feature_id>-round<N>.md`，并在回复中给出该文件路径 + 一段不超过 5 行的结论摘要。
```

---

## 第二部分 · 验收报告（子 Agent 必填回传）

> 这是硬格式。五个必填字段一个都不能空；空字段视为报告无效，父 Agent 必须打回重做。

```markdown
# 验收报告 · <FEATURE_ID>

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | <FEATURE_ID> |
| feature_title | <标题> |
| 轮次 | round <N> |
| **本期项目进展日期** | **<YYYY-MM-DD>**（本次验收所对应的项目进度日，如 T7 对应 2026-12-13） |
| 报告生成时间 | <YYYY-MM-DD HH:mm> |
| 代码基线 | <commit sha> |
| 验收方 | <子 Agent 代号> |
| 判定 | **PASS** / **FAIL** / **BLOCKED** |

## 二、验收结果

**总判定：`PASS` / `FAIL` / `BLOCKED`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | — |
| AC2 | FAIL | 输出顺序与 PowerPoint 不一致 |
| AC3 | PASS | — |

> 总判定规则（不可协商）：
> - 全部 AC 为 PASS 且附加检查全过 → `PASS`
> - 任一 AC 为 FAIL → `FAIL`
> - 因环境/依赖/外部服务不可用而无法执行 → `BLOCKED`（必须在「通过/失败原因」中写明阻塞点与已尝试的排除手段）
> - BLOCKED **不得**被当成 PASS。

## 三、通过 / 失败原因

> FAIL 或 BLOCKED 时必填，逐条对应失败的 AC，写清楚"实际发生了什么"与"期望发生什么"，二者必须可对比。
> PASS 时可写一句"全部 AC 达成"。

### AC2 失败
- **期望**：按 `presentation.xml.rels` 顺序输出 slide，slide10 应排在第 10 位
- **实际**：slide10 排在第 2 位，输出序列为 `[1, 10, 11, 2, 3, ...]`
- **定位**：`packages/docparse/src/pptx/order.ts:34`，使用了 `fs.readdir` 后 `.sort()`，按字典序而非关系文件顺序
- **影响范围**：所有页数 ≥ 10 的课件，页序全错；其余功能不受影响
- **严重级别**：P0（图谱证据会指向错误页面，属阻断级）

## 四、复现步骤

> 必填。要求：一个从未接触过本项目的工程师，照着抄就能复现同样的结果。
> 每步给出**完整命令**（含工作目录），不要写"运行测试"这种无法执行的描述。

```bash
# 环境：Node 22 / pnpm 9 / Windows 11 或 Ubuntu 22.04
cd H:/ExamGraph
pnpm install
pnpm --filter @examgraph/docparse build

# 1. 用乱序样本复现页序问题
node -e "
const {readSlides} = require('./packages/docparse/dist/pptx/index.js');
readSlides('data/fixtures/pptx/order-shuffled/sample.pptx')
  .then(s => console.log(s.map(p => p.title)));
"

# 实际输出：['封面','第10页','第11页','第2页','第3页', ...]
# 期望输出：['封面','第2页','第3页', ... , '第10页','第11页']
```

**复现稳定性**：<每次必现 / 3 次中出现 2 次 / 偶发，条件为……>

**最小复现数据**：`data/fixtures/pptx/order-shuffled/sample.pptx`（已随仓库提供，2.1 MB）

## 五、解决方案

> 必填。不是"建议排查某个方向"，而是给出可执行的修复。
> 若你认为这是设计问题而非实现问题，写清"改规格"的方案并标注需父 Agent 裁决。

**修复方案 A（推荐）**
- 改动文件：`packages/docparse/src/pptx/order.ts`
- 改动内容：删除 `readdir().sort()`，改为解析 `ppt/_rels/presentation.xml.rels`，按 `<Relationship Id="rIdN">` 在 `presentation.xml` 的 `<p:sldIdLst>` 中出现的顺序取目标
- 关键代码：
  ```ts
  const rels = parseRels(await zip.read('ppt/_rels/presentation.xml.rels'));
  const pres = parsePresentation(await zip.read('ppt/presentation.xml'));
  const ordered = pres.sldIdLst.map(id => rels[pres.sldIdToRid[id]]);
  ```
- 回归风险：需同时兼容"rels 中缺失某个 rId"的畸形文件，缺失时追加到末尾并告警
- 预计工作量：2 小时

**验收复跑清单**（修复后需重新执行的 AC）
- AC1、AC2，以及 PARSE-03 的 AC1（页序错了会连带块归属错）

## 六、证据附录

> 每条 AC 一节。原文粘贴输出，不概括。

### AC1

**执行命令**

```bash
cd H:/ExamGraph && pnpm --filter @examgraph/docparse test -- pptx-order
```

**真实输出**

```text
 ✓ src/__tests__/pptx-order.test.ts (3 tests) 412ms
   ✓ 按 rels 顺序还原页序
   ✗ 跳过隐藏页  →  expected 5 to be 4
 Test Files  1 failed (1)
      Tests  1 failed | 2 passed (3)
```

**判定**：FAIL（隐藏页未被跳过）

## 七、附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| pnpm lint | 通过 | 0 errors, 0 warnings |
| pnpm typecheck | 通过 | 0 errors |
| pnpm test 全量 | 通过 | 218 passed |
| 未越界修改契约 | 通过 | `git diff --stat` 仅含 docparse 目录 |
| 无密钥入库 | 通过 | 扫描结果为空 |
| 包边界约束 | 失败 | `order.ts:3` 出现 `import fs from 'node:fs'` |

## 八、规格疑问（可选）

> 当你认为 feature_list.json 的验收项与 examgraph.md 冲突、或验收项本身无法被机器判定时填写。不要自行修改规格。

- 疑问：`PARSE-03` 的 AC4 要求"每页至少一个块"，但纯图片页在 VLM 未接入时可能产出 0 块。
- 建议：改为"每页至少一个块，或该页被标记为 `parseStatus='image_only'`"。
- 需裁决方：启动物理 Agent / 项目负责人。

## 九、结论摘要（不超过 5 行）

<一段话，让不看全文的人也能知道：能不能进下一阶段、卡在哪、下一步谁做什么。>
```

---

## 第三部分 · 判定细则

### 3.1 PASS 的充分条件

一条 AC 被判 PASS，必须同时满足：

1. 验收方**亲自执行**了 `check` 中描述的验证方式；
2. 输出被**原文粘贴**，且输出确实体现了 AC 要求的行为；
3. 换一个执行者按「复现步骤」重跑，能得到同样的结果。

任一条不满足，判 FAIL（不是 BLOCKED）。"跑了但结果不稳定"属于 FAIL，不属于 BLOCKED。

### 3.2 FAIL 与 BLOCKED 的边界

| 情况 | 判定 |
|------|------|
| 代码有缺陷、输出不符预期 | FAIL |
| 测试存在但断言与 AC 不对应 | FAIL |
| 依赖服务未启动、密钥缺失、网络不通，且已尝试按 README 排除 | BLOCKED |
| 前置 feature 未完成导致无法执行 | BLOCKED（须在报告中点名是哪个 feature） |
| 需要人工凭据的 AC（双人标注独立性等）凭据缺失，或声明人就是开发 Agent | FAIL（不是 BLOCKED，见 §3.5） |
| 验收方自己不确定 | FAIL，并在「规格疑问」写清不确定点 |

### 3.3 反作弊条款（父 Agent 检查子 Agent 报告时逐条核对）

以下任一情形的报告直接判无效，打回重做：

- 报告中的输出是概括而非原文（例如"测试全部通过"但无 `Test Files ... passed` 行）
- 同一段输出被复用到多个 AC 下
- 复现步骤里出现"运行相关测试"这类无法执行的描述
- 判定为 PASS 但「证据附录」里对应 AC 无命令无输出
- 五个必填字段（进展日期 / 验收结果 / 原因 / 复现步骤 / 解决方案）任一为空
- 子 Agent 修改了源码或测试断言

### 3.4 五个必填字段的最小要求

| 字段 | 最小要求 | 常见不达标写法 |
|------|----------|----------------|
| **本期项目进展日期** | 具体日期 + 对应排期日（如 `2026-12-13 / T7`） | "本周"、"近期"、留空 |
| **验收结果** | `PASS` / `FAIL` / `BLOCKED` 三选一，且与 AC 表一致 | "基本通过"、"大部分完成" |
| **通过/失败原因** | 期望 vs 实际 的对比 + 定位到文件行 | "有问题"、"不符合预期" |
| **复现步骤** | 可直接复制执行的完整命令序列 | "重现一下这个 bug" |
| **解决方案** | 可执行的改动方案 + 涉及文件 + 回归风险 + 需复跑的 AC | "请开发修复"、"需要排查" |

### 3.5 需要人工凭据的 AC（双人标注 / 人工评测）

有些 AC 的验证对象是**人的行为**（例如"第二人独立标注同一章"），验收方无法靠执行命令复现。
这类 AC 必须由 feature_list.json 拆成两条，分别判定：

| 拆分 | 判定对象 | 判定方式 |
|---|---|---|
| 规范完备性（机器可判） | 规范文件内容 + 可复算脚本 | 验收方亲自执行命令、原文粘贴输出 → PASS / FAIL |
| 人工凭据（不可机器判） | 声明人 / 声明日期 / 声明原文 | 凭据齐备且声明人 ≠ 开发 Agent → PASS；否则 FAIL |

硬要求：

- 独立性凭据必须是**声明人原文**，含日期与「标注前未打开 <标注者 A 结果文件路径>」这句话；**不得由开发 Agent 代写**。
- **不得**用文件 mtime、git 历史、目录结构等间接证据推断"两人是独立的"并据此判 PASS —— 时间戳证明不了独立性。
- 声明人与开发 Agent 是同一人（或声明人即验收方自己）→ FAIL。
- 标注结果文件必须在规范文档之外单独存档（规范保持空白表单），否则判 FAIL。

---

## 第四部分 · 汇总规则（父 Agent 使用）

### 4.1 单 feature 归档

```text
qa_reports/
├─ <FEATURE_ID>-round<1..n>.md      # 每次验收一份，只增不改
└─ INDEX.md                          # 汇总表，父 Agent 维护
```

`INDEX.md` 每行：

```markdown
| feature_id | 轮次 | 进展日期 | 判定 | 未过 AC | 阻塞点 | 下次动作 |
|---|---|---|---|---|---|---|
| PARSE-03 | 1 | 2026-12-08 / T2 | FAIL | AC1,AC2 | 页序按字典序排序 | 开发修复后 round2 |
```

### 4.2 打回规则

- **FAIL**：父 Agent 把「通过/失败原因」+「复现步骤」+「解决方案」原样转给开发 Agent（不要自己重写，重写会丢信息），修复后开 round+1。
- **同一条 AC 连续 3 轮 FAIL**：升级处理——父 Agent 必须重新审视该 AC 本身是否可达成，或该 feature 是否应拆小；不得继续无脑打回。
- **BLOCKED**：父 Agent 先解阻塞（补环境、补依赖 feature），解完再开新一轮，不得跳过。

### 4.3 Checkpoint 汇总（GATE-01/02/03）

Gate 报告额外要求：

1. **通关条件逐条列出**（feature_list.json 中该 GATE 的 acceptance）；
2. **本周期内所有 feature 的判定分布**（PASS 数 / FAIL 数 / BLOCKED 数）；
3. **降级决策建议**：若未达 gate 条件，按 `examgraph.md §11.2` 给出应切到哪个档位（L0/L1/L2）及具体降级动作；
4. **不做的事**：不在 gate 报告里夹带新需求。

### 4.4 项目级别健康度（每 3 天一次）

```markdown
## 健康度快照 · <日期>

| 指标 | 数值 |
|---|---|
| 已完成 feature（PASS 且归档） | n / 69 |
| 当前阻塞 feature | 列出 id 与阻塞原因 |
| 平均打回轮次 | x.x |
| 最久未通过的 feature | <id>，已 <k> 轮 |
| 累计复跑 AC 数 | n |
| 风险提示 | 一句话 |
```

---

## 第五部分 · 一句话原则

> **验收方的工作是让问题在开发前暴露，不是让报告好看。一份全是 PASS 但没有一行原始输出的报告，等于没验收。**
