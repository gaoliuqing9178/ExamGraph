# 验收报告 · MEDIA-02

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | MEDIA-02 |
| feature_title | 口播稿生成：从 Lecture 派生可朗读文本，去 Markdown、公式转口语、插引导语与停顿。 |
| 轮次 | round 2 |
| **本期项目进展日期** | **2026-12-21 / T10** |
| 报告生成时间 | 2026-12-21 21:31 |
| 代码基线 | dev HEAD `824d2051866266076f1174f8436ae64572eaa855` + 当前工作区未提交的候选变更（`git status -sb` 与 `git diff` 当前内容，原文见 `qa_reports/WEB-10-round2.md` §七.1 与本报告 §七.3；已核对 `packages/schema`、`apps/api`、`packages/engine` 零差异）。验收方只写 `.tmp/workflow/qa-media02-web10-r2/` 下的探针/日志与本批 2 份报告，未修改候选源码、测试断言或规格，未改动 round 1 报告与 `WEB-14-round1.md`。 |
| 验收方 | QA-MEDIA02-WEB10-R2（独立验收子代理，全新上下文，未参与实现） |
| 判定 | **FAIL** |

## 二、验收结果

**总判定：`FAIL`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 20 份实际 S8 金标实跑讲义 + 20 份注入常见 Markdown 的变体经独立正则检查违例数均为 0，`hasScriptMarkdown=false`，`a*b`/`x_1` 与正文保留（§六 AC1）。 |
| AC2 | FAIL | 带 speech 的 18/18 公式、9/9 纯 LaTeX 对照与 102 条例题公式 0 反斜杠命令残留通过，round 1 的 8 条失败全部修复；但实际讲义缺少 speech 的例题公式仍有 4 类/6 处明确误读：`dst_MAC`/`IP_dst` → `dst 下标 M AC`/`IP 下标 d st`、`RESV_merged` → `RESV 下标 m erged`、`Prefix = 01-00-5E-0...` → `01 减 00 减 5E-0...`（§六 AC2）。 |
| AC3 | PASS | 10 份讲义 `estimateTtsBudget(script).chars` 与 `script.charCount`、分段码点计数误差全 0；与含换行 `script.text` 误差 max 1.0886%（< 10%）（§六 AC3）。 |
| AC4 | PASS | 10 份讲义连续两次生成 JSON 字节完全一致，逐份 SHA-256 相同、`firstDiffAt=-1`（§六 AC4）。 |
| AC5 | PASS | 经 AGENT-08 `generateLecture` 实际入口生成 Lecture 后经 `@examgraph/media` 公共导出 `buildNarrationScript` 产稿：稿件含全部 3 段讲义正文、公式口语与 10 个 400ms 停顿；原页独有备注句与备注 speech 均未出现；仅有备注证据的讲义段仍被朗读；非备注公式块的 `DocBlock.speech` 在例题中生效（§六 AC5）。 |

> 总判定规则（不可协商）：全部 AC 为 PASS 且附加检查全过 → `PASS`；任一 AC 为 FAIL → `FAIL`。本轮 AC1/AC3/AC4/AC5 与批次附加检查通过，但 AC2 未通过 → 总判定 `FAIL`。

## 三、通过 / 失败原因

### AC2 失败
- **期望**：带 speech 的公式按 `LectureSection.speech`/`DocBlock.speech` 朗读；缺少 speech 的例题公式按已知 LaTeX 规则与语境转为口语，保留原意，逐项与期望口语文本一致，且稿件无反斜杠命令（AC2 criterion/check/evidence）。
- **实际**：
  - 通过部分：带 speech 公式 18/18 原样进入稿件；9/9 纯 LaTeX 样本逐字匹配期望；102 条例题公式 `backslashResidue=0`、`latexCommandResidue=0`（全量讲义中唯一 `\` 是 `n-dns` 讲义正文 Windows 路径 `C:\Windows\System32\drivers\etc\hosts`，非 LaTeX 命令）；round 1 的 8 条确定性失败（`Wi-Fi`/`!=`、`->`、`/25`、`<-`、`access-list`、`RSVP ->`、`TCP/443`、`\text{min\_bandwidth}`）均已修复且与期望完全一致。
  - 仍失败：实际金标讲义 `lectures.json` 的 `workedExample.steps` 中仍有 4 类（6 处）缺少 speech 的公式被读错，且均出现在 `buildNarrationScript` 实际产出的 `workedExample` 段：
    1. `n-six-steps`：`Frame: dst_MAC=X, IP_dst=B, TTL=64` → 实际 `Frame: dst 下标 M AC 等于 X, IP 下标 d st 等于 B, TTL 等于 64`；同节点另两条 `dst_MAC=W`/`dst_MAC=B` 同样为 `dst 下标 M AC`、`IP 下标 d st`。期望保留标识符语义（如 `dst MAC`、`IP dst`），实际把 `dst_MAC`/`IP_dst` 拆成单字符下标并把 `MAC` 拆成 `M AC`、`dst` 拆成 `d st`。
    2. `n-rsvp`：`Merge at R2: RESV_1 + RESV_2 -> RESV_merged` → 实际 `Merge at R2: RESV 下标 1 加 RESV 下标 2 得到 RESV 下标 m erged`；`R2 -> R1 -> Tx (RESV_merged)` → 实际 `R2 得到 R1 得到 Tx (RESV 下标 m erged)`。期望 `RESV merged`（或至少 `RESV 下标 merged`），实际把 `merged` 拆成 `m` + `erged` 并读作 "RESV 下标 m erged"，语义破碎。
    3. `n-multicast-basics`：`Prefix = 01-00-5E-0...` → 实际 `Prefix 等于 01 减 00 减 5E-0...`。期望保留 MAC 前缀连字符 `01-00-5E-0...`（同讲义下一条 `01-00-5E-01-01-01` 已正确保留），实际把前两段连字符读成减号，TTS 会读成 "零一减零零减五 E 零..."。
  - 另有观察项（未计入上述硬失败，但同属缺少 speech 的例题公式读法问题）：`Data Field Range: 46 - 1500 bytes` → `46 减 1500`、`172.16.20.1 - 172.16.20.126` → `减`（范围连字符读成减号，4 条）；`\text{EtherType} = 0\text{x}0800` → `0 x 0800`（十六进制前缀被拆开）；`Reference BW = 10^8, Interface BW = 10^{10}` → 逗号丢失（2 条）。
- **定位**：
  - `packages/media/src/script.ts:361-374` 的 `_` 处理：除 `\text{...}` 内的 `\_` 外，任何 `_` 都走 `readGroup` 下标分支；`readGroup`（`:223-239`）对无花括号下标只取单个字符，导致 `dst_MAC`→`下标 M`+`AC`、`IP_dst`→`下标 d`+`st`、`RESV_merged`→`下标 m`+`erged`。
  - `packages/media/src/script.ts:241-252` 的 `isAddressHyphen`：要求 `parts.length >= 3` 且每个 `part` 长度恰为 2 位十六进制；`01-00-5E-0...` 的末段 `0...` 不满足，整段回落到 `:385-401` 的减号分支，输出 `01 减 00 减 5E-0...`。
  - `packages/media/src/script.ts:436-445` 的 `/` 规则与 `:241-252` 连字符规则、`:361-374` 下划线规则均只覆盖部分形态，缺少真实金标中截断 MAC 前缀与非花括号标识符下划线用例。
- **影响范围**：实际主金标实跑 50 份讲义、102 条例题公式中 6 处（`n-six-steps` 3 处、`n-rsvp` 2 处、`n-multicast-basics` 1 处）口播稿含义被破坏，TTS 朗读会误导听讲；影响 MEDIA-02 AC2 与 MEDIA-03（TTS 合成依赖本模块口播稿）的输入质量。不影响其他 feature 的独立 AC。
- **严重级别**：P1（阻断 MEDIA-02 验收；语义正确性问题，非崩溃类）。

### AC1 / AC3 / AC4 / AC5 通过
- 期望与实际一致：AC1 违例数 0；AC3 误差 max 1.0886% < 10%；AC4 两次生成 diff 为空；AC5 实际讲义入口产稿不含原页独有备注且保留备注证据段与公式口语。证据见 §六。

## 四、复现步骤

> 环境：Windows 11 + Git Bash；Node v22.20.0；pnpm 11.1.3；Postgres 16 已运行于 `localhost:15432`。工作目录均为 `H:/ExamGraph`。探针脚本与日志保留在 `.tmp/workflow/qa-media02-web10-r2/`，可直接复跑。

```bash
cd H:/ExamGraph
pnpm install

# 0) 全量门禁与 schema 一致性（附加检查，原文见 §七）
EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph' EXAMGRAPH_PG_TEST=1 pnpm verify > .tmp/workflow/qa-media02-web10-r2/verify.log 2>&1; echo "VERIFY_EXIT=$?"
pnpm schema:check > .tmp/workflow/qa-media02-web10-r2/schema-check.log 2>&1; echo "SCHEMA_CHECK_EXIT=$?"

# 1) AC1：20 份实际金标讲义 + 20 份 Markdown 注入变体，独立正则检查
pnpm exec tsx .tmp/workflow/qa-media02-web10-r2/media-ac1.ts

# 2) AC2：带 speech 公式、LaTeX 对照、全量例题公式命令残留与实际缺少 speech 公式逐项期望对照（退出码 2 = 4 条剩余误读）
pnpm exec tsx .tmp/workflow/qa-media02-web10-r2/media-ac2.ts; echo "AC2_EXIT=$?"
pnpm exec tsx .tmp/workflow/qa-media02-web10-r2/segment-snippets.ts

# 3) AC3：10 份讲义口播稿字符数与 TTS 预算估算误差分布
pnpm exec tsx .tmp/workflow/qa-media02-web10-r2/media-ac3.ts

# 4) AC4：10 份讲义连续两次生成，逐份 SHA-256/逐字符 diff 比对
pnpm exec tsx .tmp/workflow/qa-media02-web10-r2/media-ac4.ts

# 5) AC5：经 AGENT-08 generateLecture 实际讲义入口产出 Lecture，再经 @examgraph/media 公共导出产出口播稿
pnpm exec tsx .tmp/workflow/qa-media02-web10-r2/media-ac5.ts
```

**复现稳定性**：全部为确定性纯函数/桩模型探针，每次必现。AC1/AC3/AC4/AC5 退出码均为 0；AC2 退出码 2（4 条剩余误读，6 处实际讲义公式）；AC2 的 18/18 带 speech 公式、9/9 LaTeX 对照与 round 1 的 8 条回归用例在每次运行中都通过。

**最小复现数据**：
- AC1–AC4 输入：`.tmp/workflow/agent08/lectures.json`（AGENT-08 主金标实跑产出的 50 份 Lecture，SHA-256 `fdb82d09cd94b74ab1ab91fb0beb7357d246b25f1f67b57064bd07a40f8370b1`，311393 字节；由 `pnpm agent08:gold` 生成，当前工作区保留）。
- AC5：脚本内联构造的 `DocPage`（同时含 `body1`/`f1`/`f2` 正文与公式块、独有备注块 `note!s1`，备注带 `latex: 'y^3'` 与 `speech`）、节点与桩 `generateLecture` 响应。
- 复现脚本：`.tmp/workflow/qa-media02-web10-r2/media-ac{1,2,3,4,5}.ts`、`.tmp/workflow/qa-media02-web10-r2/segment-snippets.ts`。

## 五、解决方案

**修复方案 A（推荐）：补齐未加花括号的标识符下划线与截断 MAC 前缀连字符规则**
- 改动文件：`packages/media/src/script.ts`
- 改动内容：
  1. 下划线 `_`（`script.ts:361-374`）：区分“数学下标”与“纯文本标识符”。当 `_` 后不是 `{` 且 `_` 前后均为字母数字、`_` 后紧跟字母时，按标识符词分隔处理（输出空格并继续原样缓冲后续字母数字串），不要进入 `readGroup` 单字符下标分支；`_{...}` 与 `_` 后紧跟数字（如 `RESV_1`、`x_2`）保留现有下标/次方读法。这样 `dst_MAC`→`dst MAC`、`IP_dst`→`IP dst`、`RESV_merged`→`RESV merged`，同时不破坏 `TTL_{new}`、`Metric_{R3 \to RIP}`、`x_1`。
  2. MAC 前缀连字符（`script.ts:241-252` `isAddressHyphen`）：允许末段为截断/省略形态（如 `0...`、单 hex 字符），或在 `convertLatex` 的 `-` 分支识别 `(?:[0-9A-Fa-f]{2}-){2,}[0-9A-Fa-f]{1,2}(?:\.\.\.)?` 形式的十六进制/ MAC 片段并原样保留连字符。这样 `01-00-5E-0...` 与既有 `01-00-5E-01-01-01` 一致保留，不误读为减号。
  3. 可选加固（同 AC2 观察项）：范围连字符（两侧均为数字且含空格、上下文为 `Range` 或 IP 范围）读作“到”；`0\text{x}0800` 在 `\text{x}` 紧跟数字前缀时保留 `0x0800`；`latexToSpeech` 的标点清理仅去除纯标点 token，避免吞掉 `10^8, Interface` 的逗号。
  4. 回归用例：把 `lectures.json` 中上述真实公式（`Frame: dst_MAC=X, IP_dst=B, TTL=64`、`Frame: dst_MAC=W, IP_dst=B, TTL=63`、`Frame: dst_MAC=B, IP_dst=B, TTL=63`、`Merge at R2: RESV_1 + RESV_2 -> RESV_merged`、`R2 -> R1 -> Tx (RESV_merged)`、`Prefix = 01-00-5E-0...`）及其期望口语文本固化到 `packages/media/src/script.test.ts`，锁定期望输出。
- 关键代码（示意）：
  ```ts
  // script.ts 主循环：在 ch === '^' || ch === '_' 之前单独处理标识符下划线
  if (ch === '_') {
    const prev = source[index - 1] ?? '';
    const next = source[index + 1] ?? '';
    const nextIsBrace = source.slice(index + 1).trimStart().startsWith('{');
    if (!nextIsBrace && /[A-Za-z0-9]/.test(prev) && /[A-Za-z]/.test(next)) {
      buffer += ' ';
      index += 1;
      continue;
    }
  }
  // isAddressHyphen：放宽末段为截断/省略形式
  const okPart = (part: string): boolean =>
    /^[0-9A-Fa-f]{2}$/.test(part) || /^[0-9A-Fa-f]{1,2}\.\.\.$/.test(part);
  return parts.length >= 3 && parts.every(okPart);
  ```
- 回归风险：需复核 `x_1`、`x^2 + y^2 \le r^2`、`\frac{...}{...}`、`\text{min\_bandwidth}`、`32 - 26 = 6`、`192.168.0.0/12`、`TCP/443`、`01-00-5E-01-01-01`、IPv6 `2001:db8::1` 与 Windows 路径正文；确保 AC1 无 Markdown 残留、AC3 预算、AC4 确定性、AC5 备注隔离不回归。
- 预计工作量：2–4 小时（含真实公式回归用例与全量复跑）。
- **验收复跑清单**：MEDIA-02 AC2（主失败项）；同时回归 AC1、AC3、AC4、AC5；MEDIA-03 启动时以其依赖的 MEDIA-02 口播稿样本复跑；全量 `pnpm verify`。

**无需修复项**：AC1/AC3/AC4/AC5 本轮通过；批次附加检查全过。

## 六、证据附录

### AC1

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/workflow/qa-media02-web10-r2/media-ac1.ts
```

**真实输出**

```text
{
  "source": ".tmp/workflow/agent08/lectures.json",
  "sourceCount": 50,
  "scanned": 20,
  "rawViolations": 0,
  "injectedViolations": 0,
  "keepsMathAll": true,
  "keepsBodyAll": true,
  "rawSamples": [
    {
      "index": 0,
      "nodeId": "n-internetwork",
      "chars": 2844,
      "independentHits": [],
      "segmentHits": [],
      "helperMarkdown": false
    },
    {
      "index": 1,
      "nodeId": "n-l2-switch",
      "chars": 6615,
      "independentHits": [],
      "segmentHits": [],
      "helperMarkdown": false
    },
    {
      "index": 2,
      "nodeId": "n-router",
      "chars": 5053,
      "independentHits": [],
      "segmentHits": [],
      "helperMarkdown": false
    },
    {
      "index": 3,
      "nodeId": "n-encapsulation",
      "chars": 1286,
      "independentHits": [],
      "segmentHits": [],
      "helperMarkdown": false
    }
  ],
  "injectedSamples": [
    {
      "index": 0,
      "nodeId": "n-internetwork",
      "independentHits": [],
      "helperMarkdown": false,
      "keepsMath": true,
      "keepsBody": true
    },
    {
      "index": 1,
      "nodeId": "n-l2-switch",
      "independentHits": [],
      "helperMarkdown": false,
      "keepsMath": true,
      "keepsBody": true
    },
    {
      "index": 2,
      "nodeId": "n-router",
      "independentHits": [],
      "helperMarkdown": false,
      "keepsMath": true,
      "keepsBody": true
    }
  ]
}
```

**判定**：PASS。20 份实际金标讲义 `rawViolations=0`，20 份注入 Markdown 变体 `injectedViolations=0`，`keepsMathAll=true`、`keepsBodyAll=true`。

### AC2

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/workflow/qa-media02-web10-r2/media-ac2.ts; echo "AC2_EXIT=$?"
```

**真实输出（退出码 `AC2_EXIT=2`）**

```text
{
  "speechFormulas": {
    "total": 18,
    "pass": 18
  },
  "speechSamples": [
    {
      "nodeId": "n-ipv4-header",
      "sectionId": "s1",
      "formula": "IHL \\times 32 \\text{ bits} = \\text{Header Length}",
      "expectedSpeech": "I H L times thirty two bits equals Header Length",
      "contained": true,
      "backslashInScript": false
    },
    {
      "nodeId": "n-ipv4-header",
      "sectionId": "s2",
      "formula": "\\text{Total Length} \\le 65,535 \\text{ bytes}",
      "expectedSpeech": "Total Length is less than or equal to sixty five thousand five hundred thirty five bytes",
      "contained": true,
      "backslashInScript": false
    },
    {
      "nodeId": "n-ipv4-header",
      "sectionId": "s3",
      "formula": "\\text{Offset} \\times 8 \\text{ bytes}",
      "expectedSpeech": "Offset times eight bytes",
      "contained": true,
      "backslashInScript": false
    },
    {
      "nodeId": "n-ipv4-header",
      "sectionId": "s4",
      "formula": "\\text{TTL}_{new} = \\text{TTL}_{old} - 1",
      "expectedSpeech": "New T T L equals old T T L minus one",
      "contained": true,
      "backslashInScript": false
    }
  ],
  "stepFormulas": {
    "total": 102,
    "unique": 100,
    "backslashResidue": 0,
    "latexCommandResidue": 0,
    "lecturesWithBackslashInScript": 1,
    "backslashLectures": [
      {
        "nodeId": "n-dns",
        "snippet": "osts file (/etc/hosts, C:\\Windows\\System32\\drivers\\etc\\hosts) still exi"
      }
    ]
  },
  "latexSamples": {
    "total": 9,
    "pass": 9,
    "results": [
      {
        "formula": "\\frac{10^8}{10^{10}}",
        "expected": "10 的 8 次方 除以 10 的 10 次方",
        "actual": "10 的 8 次方 除以 10 的 10 次方",
        "pass": true
      },
      {
        "formula": "x^2 + y^2 \\le r^2",
        "expected": "x 的平方 加 y 的平方 小于等于 r 的平方",
        "actual": "x 的平方 加 y 的平方 小于等于 r 的平方",
        "pass": true
      },
      {
        "formula": "\\sqrt{x} \\le 1",
        "expected": "根号 x 小于等于 1",
        "actual": "根号 x 小于等于 1",
        "pass": true
      },
      {
        "formula": "\\alpha \\to \\beta",
        "expected": "阿尔法 得到 贝塔",
        "actual": "阿尔法 得到 贝塔",
        "pass": true
      },
      {
        "formula": "2^6",
        "expected": "2 的 6 次方",
        "actual": "2 的 6 次方",
        "pass": true
      },
      {
        "formula": "32 - 26 = 6",
        "expected": "32 减 26 等于 6",
        "actual": "32 减 26 等于 6",
        "pass": true
      },
      {
        "formula": "172.16.64.0 \\neq 172.16.128.0 \\rightarrow REMOTE",
        "expected": "172.16.64.0 不等于 172.16.128.0 得到 REMOTE",
        "actual": "172.16.64.0 不等于 172.16.128.0 得到 REMOTE",
        "pass": true
      },
      {
        "formula": "1 \\text{ word} = 32 \\text{ bits} = 4 \\text{ bytes}",
        "expected": "1 word 等于 32 bits 等于 4 bytes",
        "actual": "1 word 等于 32 bits 等于 4 bytes",
        "pass": true
      },
      {
        "formula": "A \\times B \\neq C",
        "expected": "A 乘以 B 不等于 C",
        "actual": "A 乘以 B 不等于 C",
        "pass": true
      }
    ]
  },
  "expectedCases": [
    {
      "nodeId": "n-internetwork",
      "formula": "Wi-Fi 6 != Ethernet",
      "expected": "Wi-Fi 6 不等于 Ethernet",
      "kind": "round1-fixed",
      "actual": "Wi-Fi 6 不等于 Ethernet",
      "pass": true,
      "appearsInScript": true
    },
    {
      "nodeId": "n-link-state",
      "formula": "Path R1->R3->R4 cost = 10 + 10 = 20",
      "expected": "Path R1 得到 R3 得到 R4 cost 等于 10 加 10 等于 20",
      "kind": "round1-fixed",
      "actual": "Path R1 得到 R3 得到 R4 cost 等于 10 加 10 等于 20",
      "pass": true,
      "appearsInScript": true
    },
    {
      "nodeId": "n-vlsm",
      "formula": "/25",
      "expected": "斜杠 25",
      "kind": "round1-fixed",
      "actual": "斜杠 25",
      "pass": true,
      "appearsInScript": true
    },
    {
      "nodeId": "n-ipv6-nd",
      "formula": "RA <- Router",
      "expected": "RA 来自 Router",
      "kind": "round1-fixed",
      "actual": "RA 来自 Router",
      "pass": true,
      "appearsInScript": true
    },
    {
      "nodeId": "n-acl",
      "formula": "access-list 1 permit 172.16.0.0 0.0.255.255",
      "expected": "access-list 1 permit 172.16.0.0 0.0.255.255",
      "kind": "round1-fixed",
      "actual": "access-list 1 permit 172.16.0.0 0.0.255.255",
      "pass": true,
      "appearsInScript": true
    },
    {
      "nodeId": "n-rsvp",
      "formula": "Tx -> R1 -> R2 -> {Rx1, Rx2} (PATH)",
      "expected": "Tx 得到 R1 得到 R2 得到 Rx1, Rx2 (PATH)",
      "kind": "round1-fixed",
      "actual": "Tx 得到 R1 得到 R2 得到 Rx1, Rx2 (PATH)",
      "pass": true,
      "appearsInScript": true
    },
    {
      "nodeId": "n-protocol-port",
      "formula": "TCP/443 \\rightarrow HTTPS",
      "expected": "TCP 斜杠 443 得到 HTTPS",
      "kind": "round1-fixed",
      "actual": "TCP 斜杠 443 得到 HTTPS",
      "pass": true,
      "appearsInScript": true
    },
    {
      "nodeId": "n-eigrp",
      "formula": "\\text{min\\_bandwidth} = 1,000,000 \\text{ kbps}",
      "expected": "min bandwidth 等于 1,000,000 kbps",
      "kind": "round1-fixed",
      "actual": "min bandwidth 等于 1,000,000 kbps",
      "pass": true,
      "appearsInScript": true
    },
    {
      "nodeId": "n-six-steps",
      "formula": "Frame: dst_MAC=X, IP_dst=B, TTL=64",
      "expected": "Frame: dst MAC 等于 X, IP dst 等于 B, TTL 等于 64",
      "kind": "remaining-misread",
      "actual": "Frame: dst 下标 M AC 等于 X, IP 下标 d st 等于 B, TTL 等于 64",
      "pass": false,
      "appearsInScript": true
    },
    {
      "nodeId": "n-rsvp",
      "formula": "Merge at R2: RESV_1 + RESV_2 -> RESV_merged",
      "expected": "Merge at R2: RESV 下标 1 加 RESV 下标 2 得到 RESV merged",
      "kind": "remaining-misread",
      "actual": "Merge at R2: RESV 下标 1 加 RESV 下标 2 得到 RESV 下标 m erged",
      "pass": false,
      "appearsInScript": true
    },
    {
      "nodeId": "n-rsvp",
      "formula": "R2 -> R1 -> Tx (RESV_merged)",
      "expected": "R2 得到 R1 得到 Tx (RESV merged)",
      "kind": "remaining-misread",
      "actual": "R2 得到 R1 得到 Tx (RESV 下标 m erged)",
      "pass": false,
      "appearsInScript": true
    },
    {
      "nodeId": "n-multicast-basics",
      "formula": "Prefix = 01-00-5E-0...",
      "expected": "Prefix 等于 01-00-5E-0...",
      "kind": "remaining-misread",
      "actual": "Prefix 等于 01 减 00 减 5E-0...",
      "pass": false,
      "appearsInScript": true
    }
  ],
  "expectedCaseFailures": 4,
  "remainingMisreads": [
    {
      "nodeId": "n-six-steps",
      "formula": "Frame: dst_MAC=X, IP_dst=B, TTL=64",
      "expected": "Frame: dst MAC 等于 X, IP dst 等于 B, TTL 等于 64",
      "kind": "remaining-misread",
      "actual": "Frame: dst 下标 M AC 等于 X, IP 下标 d st 等于 B, TTL 等于 64",
      "pass": false,
      "appearsInScript": true
    },
    {
      "nodeId": "n-rsvp",
      "formula": "Merge at R2: RESV_1 + RESV_2 -> RESV_merged",
      "expected": "Merge at R2: RESV 下标 1 加 RESV 下标 2 得到 RESV merged",
      "kind": "remaining-misread",
      "actual": "Merge at R2: RESV 下标 1 加 RESV 下标 2 得到 RESV 下标 m erged",
      "pass": false,
      "appearsInScript": true
    },
    {
      "nodeId": "n-rsvp",
      "formula": "R2 -> R1 -> Tx (RESV_merged)",
      "expected": "R2 得到 R1 得到 Tx (RESV merged)",
      "kind": "remaining-misread",
      "actual": "R2 得到 R1 得到 Tx (RESV 下标 m erged)",
      "pass": false,
      "appearsInScript": true
    },
    {
      "nodeId": "n-multicast-basics",
      "formula": "Prefix = 01-00-5E-0...",
      "expected": "Prefix 等于 01-00-5E-0...",
      "kind": "remaining-misread",
      "actual": "Prefix 等于 01 减 00 减 5E-0...",
      "pass": false,
      "appearsInScript": true
    }
  ],
  "observations": [
    {
      "formula": "Data Field Range: 46 - 1500 bytes",
      "spoken": "Data Field Range: 46 减 1500 bytes"
    },
    {
      "formula": "172.16.20.1 - 172.16.20.126",
      "spoken": "172.16.20.1 减 172.16.20.126"
    },
    {
      "formula": "\\text{EtherType} = 0\\text{x}0800 \\rightarrow \\text{IPv4}",
      "spoken": "EtherType 等于 0 x 0800 得到 IPv4"
    },
    {
      "formula": "Reference BW = 10^8, Interface BW = 10^{10}",
      "spoken": "Reference BW 等于 10 的 8 次方 Interface BW 等于 10 的 10 次方"
    }
  ]
}
```

**补充命令（实际讲义段落原文）**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/workflow/qa-media02-web10-r2/segment-snippets.ts
```

**补充输出**

```text
{
  "nodeId": "n-six-steps",
  "segments": [
    "A发送帧给X：目的MAC为X的接口MAC，IP目的地址为B，TTL=64。Frame: dst 下标 M AC 等于 X, IP 下标 d st 等于 B, TTL 等于 64",
    "X转发给W：新建帧，目的MAC为W，IP不变，TTL减1。Frame: dst 下标 M AC 等于 W, IP 下标 d st 等于 B, TTL 等于 63",
    "W投递给B：ARP解析B的MAC，新建帧，目的MAC为B，TTL保持63。Frame: dst 下标 M AC 等于 B, IP 下标 d st 等于 B, TTL 等于 63"
  ]
}
{
  "nodeId": "n-rsvp",
  "segments": [
    "接收者 Rx1 收到 PATH 后，决定请求资源，于是向上一跳 R2 发送 RESV 消息。Rx1 得到 R2 (RESV 下标 1 )",
    "接收者 Rx2 同样向上一跳 R2 发送 RESV 消息。Rx2 得到 R2 (RESV 下标 2 )",
    "在 R2 处，来自 Rx1 和 Rx2 的 RESV 消息合并为一个单一的 RESV 消息，因为上游链路（R2 到 R1）对于这两个流是共享的。Merge at R2: RESV 下标 1 加 RESV 下标 2 得到 RESV 下标 m erged",
    "合并后的 RESV_merged 消息从 R2 发送给 R1，最后到达 Tx，完成整条路径的资源预留。R2 得到 R1 得到 Tx (RESV 下标 m erged)"
  ]
}
{
  "nodeId": "n-multicast-basics",
  "segments": [
    "Prepend the IANA multicast OUI 01-00-5E and set the 24th bit (the first bit of the fourth byte) to 0.。Prefix 等于 01 减 00 减 5E-0...",
    "Combine the parts to form the full 48-bit MAC address.。01-00-5E-01-01-01"
  ]
}
```

**判定**：FAIL。`speechFormulas` 18/18、`latexSamples` 9/9、`backslashResidue=0`、`latexCommandResidue=0`、round 1 的 8 条回归用例全过；但 `expectedCaseFailures=4`（`remainingMisreads` 4 类，覆盖 6 处实际讲义例题公式），`dst_MAC`/`IP_dst` 被拆成 `下标 M AC`/`下标 d st`、`RESV_merged` 被拆成 `下标 m erged`、`Prefix = 01-00-5E-0...` 被读成 `01 减 00 减 5E-0...`，均出现在实际 `workedExample` 口播段，未达到“两类公式均朗读正确”。

### AC3

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/workflow/qa-media02-web10-r2/media-ac3.ts
```

**真实输出**

```text
{
  "compared": 10,
  "rows": [
    {
      "nodeId": "n-internetwork",
      "scriptCharCount": 2830,
      "budgetChars": 2830,
      "segmentChars": 2830,
      "textChars": 2844,
      "estimatedAudioMs": 707500,
      "errBudgetVsCharCount": 0,
      "errBudgetVsText": 0.004923,
      "errBudgetVsSegments": 0
    },
    {
      "nodeId": "n-l2-switch",
      "scriptCharCount": 6606,
      "budgetChars": 6606,
      "segmentChars": 6606,
      "textChars": 6615,
      "estimatedAudioMs": 1651500,
      "errBudgetVsCharCount": 0,
      "errBudgetVsText": 0.001361,
      "errBudgetVsSegments": 0
    },
    {
      "nodeId": "n-router",
      "scriptCharCount": 5044,
      "budgetChars": 5044,
      "segmentChars": 5044,
      "textChars": 5053,
      "estimatedAudioMs": 1261000,
      "errBudgetVsCharCount": 0,
      "errBudgetVsText": 0.001781,
      "errBudgetVsSegments": 0
    },
    {
      "nodeId": "n-encapsulation",
      "scriptCharCount": 1272,
      "budgetChars": 1272,
      "segmentChars": 1272,
      "textChars": 1286,
      "estimatedAudioMs": 318000,
      "errBudgetVsCharCount": 0,
      "errBudgetVsText": 0.010886,
      "errBudgetVsSegments": 0
    },
    {
      "nodeId": "n-distance-vector",
      "scriptCharCount": 2042,
      "budgetChars": 2042,
      "segmentChars": 2042,
      "textChars": 2058,
      "estimatedAudioMs": 510500,
      "errBudgetVsCharCount": 0,
      "errBudgetVsText": 0.007775,
      "errBudgetVsSegments": 0
    },
    {
      "nodeId": "n-link-state",
      "scriptCharCount": 1523,
      "budgetChars": 1523,
      "segmentChars": 1523,
      "textChars": 1538,
      "estimatedAudioMs": 380750,
      "errBudgetVsCharCount": 0,
      "errBudgetVsText": 0.009753,
      "errBudgetVsSegments": 0
    },
    {
      "nodeId": "n-autonomous-system",
      "scriptCharCount": 1482,
      "budgetChars": 1482,
      "segmentChars": 1482,
      "textChars": 1494,
      "estimatedAudioMs": 370500,
      "errBudgetVsCharCount": 0,
      "errBudgetVsText": 0.008032,
      "errBudgetVsSegments": 0
    },
    {
      "nodeId": "n-tcpip-stack",
      "scriptCharCount": 7653,
      "budgetChars": 7653,
      "segmentChars": 7653,
      "textChars": 7662,
      "estimatedAudioMs": 1913250,
      "errBudgetVsCharCount": 0,
      "errBudgetVsText": 0.001175,
      "errBudgetVsSegments": 0
    },
    {
      "nodeId": "n-ipv4-header",
      "scriptCharCount": 2367,
      "budgetChars": 2367,
      "segmentChars": 2367,
      "textChars": 2381,
      "estimatedAudioMs": 591750,
      "errBudgetVsCharCount": 0,
      "errBudgetVsText": 0.00588,
      "errBudgetVsSegments": 0
    },
    {
      "nodeId": "n-protocol-port",
      "scriptCharCount": 2664,
      "budgetChars": 2664,
      "segmentChars": 2664,
      "textChars": 2678,
      "estimatedAudioMs": 666000,
      "errBudgetVsCharCount": 0,
      "errBudgetVsText": 0.005228,
      "errBudgetVsSegments": 0
    }
  ],
  "distribution": {
    "errBudgetVsCharCount": {
      "min": 0,
      "max": 0,
      "mean": 0
    },
    "errBudgetVsText": {
      "min": 0.001175,
      "max": 0.010886,
      "mean": 0.005679
    },
    "errBudgetVsSegments": {
      "min": 0,
      "max": 0,
      "mean": 0
    }
  },
  "allErrorsLt10Percent": true
}
```

**判定**：PASS。10 份讲义 `budgetChars === scriptCharCount === segmentChars`，`errBudgetVsCharCount` 与 `errBudgetVsSegments` min/max/mean 全 0；与含换行 `script.text` 的码点计数误差 max `0.010886`（1.0886%）< 10%；`allErrorsLt10Percent=true`。

### AC4

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/workflow/qa-media02-web10-r2/media-ac4.ts
```

**真实输出**

```text
{
  "compared": 10,
  "allEqual": true,
  "diffEmpty": true,
  "rows": [
    {
      "nodeId": "n-internetwork",
      "bytes": 9897,
      "firstSha256": "601cd2e580b3a8fc107609611af4c90f39f9b3b9071b689a893110a5021867de",
      "secondSha256": "601cd2e580b3a8fc107609611af4c90f39f9b3b9071b689a893110a5021867de",
      "equal": true,
      "firstDiffAt": -1
    },
    {
      "nodeId": "n-l2-switch",
      "bytes": 21302,
      "firstSha256": "14ee960bd45da6114d0332f8c994260ff1508423679e096e8d73dd2aeb959461",
      "secondSha256": "14ee960bd45da6114d0332f8c994260ff1508423679e096e8d73dd2aeb959461",
      "equal": true,
      "firstDiffAt": -1
    },
    {
      "nodeId": "n-router",
      "bytes": 16613,
      "firstSha256": "b43e5294386d556b24e01361ba0e27fb12d92570de5cf4496992564ea0fdc784",
      "secondSha256": "b43e5294386d556b24e01361ba0e27fb12d92570de5cf4496992564ea0fdc784",
      "equal": true,
      "firstDiffAt": -1
    },
    {
      "nodeId": "n-encapsulation",
      "bytes": 9526,
      "firstSha256": "66718ad4bb448abe1800925786d4cc7ff295bdcdb46b79cee706c91153aae46e",
      "secondSha256": "66718ad4bb448abe1800925786d4cc7ff295bdcdb46b79cee706c91153aae46e",
      "equal": true,
      "firstDiffAt": -1
    },
    {
      "nodeId": "n-distance-vector",
      "bytes": 16164,
      "firstSha256": "a08a138727de8438b79993caed10bd0acb6123008cae23471d37ff18ba1da0a0",
      "secondSha256": "a08a138727de8438b79993caed10bd0acb6123008cae23471d37ff18ba1da0a0",
      "equal": true,
      "firstDiffAt": -1
    },
    {
      "nodeId": "n-link-state",
      "bytes": 10780,
      "firstSha256": "d72db7fd821a0c4ade3ffb772011f9290de01dc713248446f643bcf9334e1392",
      "secondSha256": "d72db7fd821a0c4ade3ffb772011f9290de01dc713248446f643bcf9334e1392",
      "equal": true,
      "firstDiffAt": -1
    },
    {
      "nodeId": "n-autonomous-system",
      "bytes": 5709,
      "firstSha256": "9de8a6a1dc19d24c280e98bf59deb523b29791b48e6c086b717eae73104470a0",
      "secondSha256": "9de8a6a1dc19d24c280e98bf59deb523b29791b48e6c086b717eae73104470a0",
      "equal": true,
      "firstDiffAt": -1
    },
    {
      "nodeId": "n-tcpip-stack",
      "bytes": 24460,
      "firstSha256": "65d5de6ecf38a58eb33ba8e4d69527dfd0cb8d8b752f1f77933f06c9352ed24b",
      "secondSha256": "65d5de6ecf38a58eb33ba8e4d69527dfd0cb8d8b752f1f77933f06c9352ed24b",
      "equal": true,
      "firstDiffAt": -1
    },
    {
      "nodeId": "n-ipv4-header",
      "bytes": 8566,
      "firstSha256": "c47b56d102d909c6ea5f0e8f0778733a2493f3b869bb39536013fcb34df6cd3f",
      "secondSha256": "c47b56d102d909c6ea5f0e8f0778733a2493f3b869bb39536013fcb34df6cd3f",
      "equal": true,
      "firstDiffAt": -1
    },
    {
      "nodeId": "n-protocol-port",
      "bytes": 9429,
      "firstSha256": "fc98c78ff673fa39d769334bf36b62d91b43c43d8c0f32c75bfa1638e694c77a",
      "secondSha256": "fc98c78ff673fa39d769334bf36b62d91b43c43d8c0f32c75bfa1638e694c77a",
      "equal": true,
      "firstDiffAt": -1
    }
  ]
}
```

**判定**：PASS。10 份讲义两次生成 `allEqual=true`、`diffEmpty=true`，每份 `firstSha256 === secondSha256`、`firstDiffAt=-1`。

### AC5

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/workflow/qa-media02-web10-r2/media-ac5.ts
```

**真实输出**

```text
{
  "entry": "generateLecture(packages/agent S8) -> buildNarrationScript(@examgraph/media public export)",
  "lectureStatus": "verified",
  "lectureSchemaValid": true,
  "lectureContainsNoteSentence": false,
  "scriptContainsNoteSentence": false,
  "scriptContainsNoteSpeech": false,
  "scriptContainsS1Body": true,
  "scriptContainsS1Speech": true,
  "scriptContainsS2Body": true,
  "scriptContainsS3Body": true,
  "scriptContainsS3Formula": true,
  "scriptContainsBlockSpeechForWorkedExample": true,
  "outlineSegmentCount": 3,
  "outlineSegments": [
    "虚拟路由器。VRRP 通过虚拟路由器提供默认网关冗余。二的八次方",
    "备注证据段。这一段只引用原页备注作为证据，但讲义正文仍必须朗读",
    "备注证据公式段。证据仅有备注时，公式仍应转为口语而不是被删掉。x 的平方 加 1"
  ],
  "workedSegments": [
    "读取原块公式。三的平方",
    "计算。9",
    "结论。3 的平方 等于 9"
  ],
  "segmentCount": 11,
  "ssmlBreakCount": 10,
  "fullScriptText": "这一节我们讲 VRRP 冗余与抢占。\n先说结论：VRRP 提供默认网关冗余，抢占延迟控制角色切换。\n虚拟路由器。VRRP 通过虚拟路由器提供默认网关冗余。二的八次方\n备注证据段。这一段只引用原页备注作为证据，但讲义正文仍必须朗读\n备注证据公式段。证据仅有备注时，公式仍应转为口语而不是被删掉。x 的平方 加 1\n读取原块公式。三的平方\n计算。9\n结论。3 的平方 等于 9\n不要把备注当作讲义正文。\n不要忽略抢占延迟。\n虚拟路由器保网关，抢占延迟定主备。"
}
```

**判定**：PASS。实际入口 `generateLecture`（`lectureStatus=verified`，`lectureSchemaValid=true`）→ `buildNarrationScript`：`scriptContainsNoteSentence=false`、`scriptContainsNoteSpeech=false`；三段讲义正文（含仅引用备注证据的 `s2`、`s3`）与 `s3` 公式口语 `x 的平方 加 1` 均在稿中；`workedExample` 中无 speech 的 `3^2` 取到非备注公式块 `f2` 的 `DocBlock.speech`（`三的平方`）；`outlineSegmentCount=3`、`segmentCount=11`、`ssmlBreakCount=10`（11 段间 10 个 400ms 停顿）。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify`（含 PG 集成门控） | PASS（退出码 0） | 命令与完整日志见 §七.1，日志文件 `.tmp/workflow/qa-media02-web10-r2/verify.log` |
| `pnpm schema:check` | PASS（32/32 一致，退出码 0） | 见 §七.2，日志文件 `.tmp/workflow/qa-media02-web10-r2/schema-check.log` |
| 本 feature 公开契约 | PASS | `packages/media/src/index.ts` 仅新增 `SCRIPT_PAUSE_MS/buildNarrationScript/estimateTtsBudget/hasScriptMarkdown/latexToSpeech` 及 5 个类型导出；`packages/schema`、`apps/api`、`packages/engine` 零 diff；`script.ts` 无 `node:*` 导入（见 §七.3） |
| 无密钥入库 | PASS | 改动/新增文件扫描 `NO_SECRET_MATCHES`；`git status` 无 `.env`/凭据文件（§七.3） |
| ADR-3 包边界 | PASS | `pnpm verify` 的 `check:boundaries` 扫描 88 文件 0 违规；`packages/media/src/script.ts` 仅 `import type` 自 `@examgraph/schema`，无 Node IO（§七.1/七.3） |
| 依赖/许可（WEB-10 依赖核对） | PASS | `@vue-flow/core@1.48.2`（MIT，含 LICENSE，lockfile 记录上游 deprecated 说明已写入 `docs/upstream-reuse.md`）、`elkjs@0.12.2`（`EPL-2.0 OR GPL-3.0-or-later`，含 LICENSE.md），均由负责人批准并固定于 lockfile；安装状态见 `qa_reports/WEB-10-round2.md` §七.1 |
| 候选自带 Playwright e2e（补充） | PASS（22 passed） | 见 §七.4，日志 `.tmp/workflow/qa-media02-web10-r2/web-e2e.log` |

### 七.1 `pnpm verify` 原文

**执行命令**

```bash
cd H:/ExamGraph
EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph' EXAMGRAPH_PG_TEST=1 pnpm verify > .tmp/workflow/qa-media02-web10-r2/verify.log 2>&1; echo "VERIFY_EXIT=$?"
```

**真实输出（退出码 `VERIFY_EXIT=0`）**

```text
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
Scope: 9 of 10 workspace projects
packages/schema typecheck$ tsc --noEmit -p tsconfig.json
packages/schema typecheck: Done
packages/db typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
packages/media typecheck$ tsc --noEmit -p tsconfig.json
packages/media typecheck: Done
packages/engine typecheck: Done
packages/docparse typecheck: Done
packages/db typecheck: Done
apps/web typecheck$ vue-tsc --noEmit -p tsconfig.json
packages/eval typecheck$ tsc --noEmit -p tsconfig.json
packages/agent typecheck$ tsc --noEmit -p tsconfig.json
packages/eval typecheck: Done
packages/agent typecheck: Done
apps/web typecheck: Done
apps/api typecheck$ tsc --noEmit -p tsconfig.json
apps/api typecheck: Done
$ pnpm -r test && vitest run
Scope: 9 of 10 workspace projects
packages/schema test$ vitest run
packages/schema test:  RUN  v5.1.2 H:/ExamGraph/packages/schema
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  85 passed (85)
packages/schema test:    Start at  21:27:03
packages/schema test:    Duration  296ms (import 58%, tests 27%, transform 12%, worker 3%)
packages/schema test: Done
packages/docparse test$ vitest run
packages/engine test$ vitest run
packages/db test$ vitest run
packages/media test$ vitest run
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/packages/engine
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/packages/docparse
packages/media test:  RUN  v5.1.2 H:/ExamGraph/packages/media
packages/db test:  RUN  v5.1.2 H:/ExamGraph/packages/db
packages/media test:  Test Files  5 passed (5)
packages/media test:       Tests  43 passed (43)
packages/media test:    Start at  21:27:04
packages/media test:    Duration  954ms (import 71%, tests 13%, transform 9%, worker 7%)
packages/media test: Done
packages/db test:  Test Files  1 passed | 1 skipped (2)
packages/db test:       Tests  38 passed | 6 skipped (44)
packages/db test:    Start at  21:27:04
packages/db test:    Duration  1.26s (import 94%, transform 3%, worker 2%, tests 1%)
packages/db test: Done
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/docparse test:    Start at  21:27:04
packages/docparse test:    Duration  1.33s (tests 45%, import 41%, transform 7%, worker 7%)
packages/docparse test: Done
packages/engine test:  Test Files  14 passed (14)
packages/engine test:       Tests  207 passed (207)
packages/engine test:    Start at  21:27:04
packages/engine test:    Duration  40.64s (tests 96%, import 3%, transform 1%, worker 1%)
packages/engine test: Done
apps/web test$ vitest run
packages/eval test$ vitest run
packages/agent test$ vitest run
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/packages/eval
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/packages/agent
apps/web test:  RUN  v5.1.2 H:/ExamGraph/apps/web
apps/web test:  Test Files  21 passed (21)
apps/web test:       Tests  117 passed (117)
apps/web test:    Start at  21:27:45
apps/web test:    Duration  3.07s (environment 85%, import 7%, tests 6%, transform 1%)
apps/web test: Done
packages/agent test:  Test Files  16 passed (16)
packages/agent test:       Tests  129 passed (129)
packages/agent test:    Start at  21:27:45
packages/agent test:    Duration  3.84s (import 55%, tests 34%, transform 9%, worker 2%)
packages/agent test: Done
packages/eval test:  Test Files  6 passed (6)
packages/eval test:       Tests  32 passed (32)
packages/eval test:    Start at  21:27:45
packages/eval test:    Duration  4.61s (tests 73%, import 21%, transform 4%, worker 1%)
packages/eval test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/apps/api
apps/api test: {"level":30,"time":1797859671958,"pid":86192,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1797859671962,"pid":86192,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":3.266700000000128,"msg":"request completed"}
apps/api test:  Test Files  18 passed (18)
apps/api test:       Tests  99 passed (99)
apps/api test:    Start at  21:27:50
apps/api test:    Duration  8.58s (tests 71%, import 27%, transform 2%, worker 1%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph


 Test Files  14 passed (14)
      Tests  115 passed (115)
   Start at  21:27:59
   Duration  7.72s (tests 92%, import 7%, transform 1%)

$ tsx scripts/check-boundaries.ts
== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==

[packages/schema] 扫描 13 个源文件，命中 0 处

[packages/engine] 扫描 32 个源文件，命中 0 处

[packages/docparse] 扫描 43 个源文件，命中 0 处

合计：88 个文件，0 处违规（允许范围：0）
$ tsx scripts/check-strict.ts
== 严格模式正向验证（真实代码零错误） ==
PASS  根 tsconfig 无错误
$ tsx scripts/check-strict.ts "--negative"
== 严格模式反例验证（探针必须被 tsc 抓到） ==
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
.tmp/strict-eNEWNy/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-eNEWNy/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-eNEWNy/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-eNEWNy/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
VERIFY_EXIT=0
```

### 七.2 `pnpm schema:check` 原文

**执行命令**

```bash
cd H:/ExamGraph && pnpm schema:check > .tmp/workflow/qa-media02-web10-r2/schema-check.log 2>&1; echo "SCHEMA_CHECK_EXIT=$?"
```

**真实输出（退出码 `SCHEMA_CHECK_EXIT=0`）**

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
  PASS  ScopeSignal            一致
  PASS  HomeworkItem           一致
  PASS  CourseGraph            一致
  PASS  LectureSection         一致
  PASS  Lecture                一致
  PASS  DiagramNode            一致
  PASS  DiagramEdge            一致
  PASS  DiagramSpec            一致
  PASS  AudioSegment           一致
  PASS  AudioAsset             一致
  PASS  VoiceProfile           一致
  PASS  EdgeEdit               一致
  PASS  UserEdits              一致
  PASS  UserStudyState         一致
  PASS  LearningEvent          一致
  PASS  PlanParams             一致
  PASS  ExplainCard            一致
  PASS  PlanTask               一致
  PASS  ConfusionFactors       一致
  PASS  PlanDesign             一致
  PASS  Plan                   一致
  PASS  QuizItem               一致
  PASS  QuizItemValidated      一致

全部 32 个 schema 一致
SCHEMA_CHECK_EXIT=0
```

### 七.3 公开契约 / 密钥 / 边界核对原文

**执行命令**

```bash
cd H:/ExamGraph
{
echo '$ git status --porcelain -- packages/schema apps/api packages/engine'; git status --porcelain -- packages/schema apps/api packages/engine 2>/dev/null;
echo '$ git diff --stat -- packages/schema apps/api packages/engine'; git diff --stat -- packages/schema apps/api packages/engine 2>/dev/null;
echo '$ packages/media/package.json'; cat packages/media/package.json;
echo '$ grep media exports'; grep -n "export" packages/media/src/index.ts | head -20;
echo '$ node imports in boundary packages changed?'; git diff --name-only -- packages/schema packages/engine packages/docparse;
} > .tmp/workflow/qa-media02-web10-r2/contract-audit.log 2>&1
grep -rInE "(sk-[A-Za-z0-9]{16,}|API_KEY\s*[:=]\s*['\"][^'\"]+|BEGIN (RSA|EC|OPENSSH) PRIVATE KEY)" packages/media/src/script.ts packages/media/src/script.test.ts apps/web/src/views/Graph.vue apps/web/src/components/graph apps/web/e2e/web10.spec.ts docs/upstream-reuse.md || echo 'NO_SECRET_MATCHES'
grep -n "from 'node:\|require(" packages/media/src/script.ts || echo 'NO_NODE_IMPORTS'
```

**真实输出**

```text
$ git status --porcelain -- packages/schema apps/api packages/engine
$ git diff --stat -- packages/schema apps/api packages/engine
$ packages/media/package.json
{
  "name": "@examgraph/media",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "main": "./dist/index.js",
  "module": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    }
  },
  "files": [
    "dist"
  ],
  "scripts": {
    "build": "tsup",
    "typecheck": "tsc --noEmit -p tsconfig.json",
    "test": "vitest run"
  },
  "dependencies": {
    "@examgraph/schema": "workspace:*"
  },
  "devDependencies": {
    "tsup": "9.0.0",
    "typescript": "5.9.3",
    "vitest": "5.1.2"
  }
}
$ grep media exports
7:export const MEDIA_PACKAGE = '@examgraph/media' as const;
10:export {
17:export type {
25:export {
31:export type {
40:export {
52:export type {
63:export {
73:export type { VolcengineTTSConfig } from './tts/volcengine.js';
$ node imports in boundary packages changed?
```

**密钥与 Node 导入扫描输出**

```text
NO_SECRET_MATCHES
NO_NODE_IMPORTS
```

### 七.4 Playwright e2e 补充原文

**执行命令**

```bash
cd H:/ExamGraph && pnpm --filter @examgraph/web test:e2e > .tmp/workflow/qa-media02-web10-r2/web-e2e.log 2>&1; echo "E2E_EXIT=$?"
```

**真实输出（退出码 `E2E_EXIT=0`）**

```text
$ playwright test

Running 22 tests using 1 worker

  ✓   1 e2e\web01.spec.ts:23:1 › AC1：11 条路由均可达，参数化路由定位到指定资源 (1.6s)
  ✓   2 e2e\web01.spec.ts:46:1 › AC2：断网 5 秒恢复后 SSE 自动重连并补发事件 (6.3s)
  ✓   3 e2e\web01.spec.ts:61:1 › AC3：接口 500 统一 toast，无未捕获异常 (409ms)
  ✓   4 e2e\web02-web04.spec.ts:9:1 › WEB-02 AC1/AC2：拒绝隐私告知无请求；确认后授权落 settings，2 pptx + 1 pdf 合并为一门课 (1.0s)
  ✓   5 e2e\web02-web04.spec.ts:101:1 › WEB-02 AC3：上传 .ppt 旧格式给出「请另存为 .pptx」可读错误且不发起上传 (462ms)
  ✓   6 e2e\web02-web04.spec.ts:116:1 › WEB-04 AC1–AC3：目标分联动 p′/margin、预算下限校验、保存后刷新仍在 (977ms)
  ✓   7 e2e\web03-web05.spec.ts:9:1 › WEB-03 AC1–AC3：阶段/节点去重/最终图谱对齐/用量/资产/游标，刷新后全量重放恢复 (691ms)
  ✓   8 e2e\web03-web05.spec.ts:51:1 › WEB-05 AC1/AC3：按章分组 3×3 题、一次一屏、进度/剩余题数、服务端判分后初始化掌握度 (1.1s)
  ✓   9 e2e\web03-web05.spec.ts:125:1 › WEB-05 AC2：跳过微测手动选红/黄/绿写入 source=manual 的 0.15/0.55/0.90 (681ms)
  ✓  10 e2e\web06.spec.ts:25:1 › WEB-06 AC1：不可达告警条出现，点击「增加每日时长」参数变化并重算 (563ms)
  ✓  11 e2e\web06.spec.ts:63:1 › WEB-06 AC1：点击「降低目标分」把目标分 80→60 并同步参数 (520ms)
  ✓  12 e2e\web06.spec.ts:87:1 › WEB-06 AC2：每张卡片徽章与 modes[0] 一致，自动比对不一致数 0 (457ms)
  ✓  13 e2e\web06.spec.ts:117:1 › WEB-06 AC3：写入完成并重算，1 秒内刷新任务/横幅，锁定项保留且数值一致 (586ms)
  ✓  14 e2e\web06.spec.ts:176:1 › WEB-06 AC4：音频未就绪标注灰点与提示，开始学习进入对应节点路由 (720ms)
  ✓  15 e2e\web06.spec.ts:209:1 › WEB-06 按天学习会话：连续同类合并仍保留每个任务节点入口 (468ms)
  ✓  16 e2e\web10.spec.ts:40:1 › WEB-10 AC1：80 节点画布首次渲染 < 1.5 秒 (752ms)
  ✓  17 e2e\web10.spec.ts:56:1 › WEB-10 AC2：点击节点只高亮正确的上下游集合（3 组断言集合相等） (716ms)
  ✓  18 e2e\web10.spec.ts:80:1 › WEB-10 AC2 回归：金标 50 节点图 ELK 布局后可完整 fit 并点击 3 个节点断言集合相等 (1.3s)
  ✓  19 e2e\web10.spec.ts:112:1 › WEB-10 AC3/聚合：章级聚合、下钻节级与往返切换不丢选中态 (915ms)
  ✓  20 e2e\web14.spec.ts:23:1 › WEB-14 AC1：dry-run 预览的耗时增量、被挤出任务与分差与确认后实际一致 (656ms)
  ✓  21 e2e\web14.spec.ts:92:1 › WEB-14 AC2：取消纳入不改变已有用户状态或计划 (611ms)
  ✓  22 e2e\web14.spec.ts:137:1 › WEB-14 AC3：暂缓项都带三种原因之一，且展示依据/置信度/风险 (480ms)

  22 passed (23.0s)
E2E_EXIT=0
```

## 八、规格疑问与观察（可选）

1. **`formula` 字段与真实讲义字符集契约**：§3.4 schema 注释称 `formula` 为 LaTeX，但 AGENT-08 实跑 50 份讲义中 102 条例题 `formula` 大量为非 LaTeX 纯文本/ASCII 标识符（含 `dst_MAC`、`IP_dst`、`RESV_merged`、`Prefix = 01-00-5E-0...`、`46 - 1500`、`0\text{x}0800`）。AC2 要求“按已知 LaTeX 规则”且“朗读正确”，两者在真实数据上仍有冲突。建议负责人明确二选一：(a) 在 S8 校验/提示词约束 `formula` 为合法 LaTeX（或要求模型同时给出 `speech`）；(b) MEDIA-02 明确定义纯文本/标识符公式的口语规则（未加花括号 `_` 作词分隔、截断 MAC 连字符保留、范围连字符读“到”等）。本轮按 AC2 的“保留含义/朗读正确”判定剩余 4 类误读为 FAIL。
2. **AC5“实际讲义入口”**：仓库当前仍无 `/lectures/:nodeId` 口播稿 API 路由；本轮按“AGENT-08 `generateLecture`（实际讲义生成入口）→ `@examgraph/media` 公共导出 `buildNarrationScript`”验证。若后续要求在 API worker 持久化口播稿，应由 MEDIA-03/API 批次接线并在对应 AC 复验。
3. **round 1 观察项复核**：round 1 §八提到的 GFM 表格/引用式链接/HTML 标签等非标准 Markdown 边界不在本轮 20 份标准讲义内，未计入 AC1；本轮 AC1 对 20 份实际讲义与常见 Markdown 注入变体均为 0 违例。

## 九、结论摘要

MEDIA-02 round 2 总判定 **FAIL**：AC1/AC3/AC4/AC5 通过，AC2 仍未通过——round 1 的 8 条失败已修复，但实际金标讲义缺少 speech 的例题公式仍有 4 类/6 处误读（`dst_MAC`/`IP_dst` 拆成单字符下标、`RESV_merged` 读成 `下标 m erged`、`01-00-5E-0...` 连字符读成减号）。批次附加检查全过（`pnpm verify` 退出 0、`pnpm schema:check` 32/32、边界 88 文件 0 违规、无密钥、依赖许可与批准记录齐全）。下一步请按 §五修复 `packages/media/src/script.ts` 的标识符下划线与截断 MAC 连字符规则，补真实公式回归用例后开 round 3 由全新验收方复验；MEDIA-03 依赖本模块口播稿，需在修复后复跑。
