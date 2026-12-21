# 验收报告 · MEDIA-02

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | MEDIA-02 |
| feature_title | 口播稿生成：从 Lecture 派生可朗读文本，去 Markdown、公式转口语、插引导语与停顿。 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-21 / T10** |
| 报告生成时间 | 2026-12-21 21:21 |
| 代码基线 | dev HEAD `824d2051866266076f1174f8436ae64572eaa855` + 当前工作区候选变更（`git diff --name-status` 与 `git ls-files --others --exclude-standard` 原文见 `.tmp/workflow/qa-media02-web10-web14/contract-audit.log`；已核对 `packages/schema`、`apps/api`、`packages/engine` 零差异）。验收方只写 `.tmp/workflow/qa-media02-web10-web14/` 下的临时脚本/日志与本批 3 份报告，未修改候选源码、测试断言或规格。 |
| 验收方 | QA-MEDIA02-WEB10-WEB14-R1（独立验收子代理，全新上下文，未参与实现） |
| 判定 | **FAIL** |

## 二、验收结果

**总判定：`FAIL`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 20 份实际 S8 金标实跑讲义与 20 份注入常见 Markdown 的变体经独立正则检查违例数均为 0；`hasScriptMarkdown=false`；`a*b`/`x_1` 与正文保留（§六 AC1）。 |
| AC2 | FAIL | 带 speech 的 18/18 公式与 9/9 纯 LaTeX 对照通过，102 条例题公式无反斜杠命令残留；但实际讲义缺少 speech 的例题公式有 8 类可复现误读（`->`→"减 大于"、`<-`→"小于 减"、`/25`→"除以 25"、`Wi-Fi`/`access-list`→"减"、`!=`→"! 等于"、`TCP/443`→"TCP 除以 443"、`\text{min\_bandwidth}`→"min _ bandwidth"），未做到"保留含义/逐项朗读正确"（§六 AC2）。 |
| AC3 | PASS | 10 份讲义 `estimateTtsBudget(script).chars` 与 `script.charCount` 误差 min/max/mean 均为 0；与含换行的 `script.text` 独立码点计数误差 max 1.0886%（< 10%）（§六 AC3）。 |
| AC4 | PASS | 10 份讲义连续两次生成 JSON 字节完全一致，SHA-256 逐份相同、diff 为空（§六 AC4）。 |
| AC5 | PASS | 经 AGENT-08 `generateLecture` 实际入口生成 Lecture 后再经 `@examgraph/media` 公共导出 `buildNarrationScript` 产稿：稿件包含全部 3 段讲义正文、公式口语与 400ms 停顿；页面独有备注句与备注 speech 均未出现，仅有备注证据的讲义段仍被朗读（§六 AC5）。 |

> 总判定规则（不可协商）：全部 AC 为 PASS 且附加检查全过 → `PASS`；任一 AC 为 FAIL → `FAIL`。本轮 AC1/AC3/AC4/AC5 与批次附加检查通过，但 AC2 未通过 → 总判定 `FAIL`。

## 三、通过 / 失败原因

### AC2 失败
- **期望**：缺少 `speech` 的例题公式按口语读法保留原意（"公式读法保留含义"）；例如 `Path R1->R3->R4 ...` 中 `->` 应读作"到/得到"、`Wi-Fi 6 != Ethernet` 应读作"Wi-Fi 6 不等于 Ethernet"、`/25` 应按 CIDR 前缀读作"斜杠 25"、`RA <- Router` 的 `<-` 应读作"来自"、`access-list` 的连字符不应读成减号、`TCP/443` 按端口/斜杠读、`\text{min\_bandwidth}` 不应拆出下划线；逐项比对应与期望口语一致（§六 AC2）。
- **实际**：`buildNarrationScript` 对实际 50 份金标实跑讲义（`lectures.json`，SHA-256 `fdb82d09cd94b74ab1ab91fb0beb7357d246b25f1f67b57064bd07a40f8370b1`）中缺少 speech 的 102 条例题公式（41 条含 `\`、61 条不含）逐条转换后，出现以下实际稿件片段（均在 `workedExample` 段落的 `segment.text` 中）：
  - `n-internetwork` `Wi-Fi 6 != Ethernet` → `Wi 减 Fi 6 ! 等于 Ethernet`
  - `n-link-state` `Path R1->R3->R4 cost = 10 + 10 = 20` → `Path R1 减 大于 R3 减 大于 R4 cost 等于 10 加 10 等于 20`
  - `n-vlsm` `/25` → `除以 25`（`/26`、`/30` 同样）
  - `n-ipv6-nd` `RA <- Router` → `RA 小于 减 Router`
  - `n-acl` `access-list 1 permit 172.16.0.0 0.0.255.255` → `access 减 list 1 permit ...`
  - `n-rsvp` `Tx -> R1 -> R2 -> {Rx1, Rx2} (PATH)` → `Tx 减 大于 R1 减 大于 R2 减 大于 Rx1, Rx2 (PATH)`
  - `n-protocol-port` `TCP/443 \rightarrow HTTPS` → `TCP 除以 443 得到 HTTPS`
  - `n-eigrp` `\text{min\_bandwidth} = 1,000,000 \text{ kbps}` → `min _ bandwidth 等于 1,000,000 kbps`
  另：全量分类探针在 100 条唯一例题公式中列出 31 条含 ASCII 箭头/连字符/斜杠/下划线等疑似误读（`.tmp/workflow/qa-media02-web10-web14/ac2-classify.log`），上文 8 条为逐项期望对照的确定性失败。
- **定位**：`packages/media/src/script.ts:241-408` 的 `convertLatex`：`if (ch === '-')`（349 行）无条件输出"减"；`if (ch === '<')`/`if (ch === '>')`（361/372 行）未处理 `->`/`<-` 组合；未处理 `!=`；`if (ch === '/')`（389 行）仅在 IPv4 点分地址后识别 CIDR，前缀 `/25` 与 `TCP/443` 落入"除以"；转义分支 `escaped === '_'`（313-315 行）将 `\_` 单独输出为 `_`；`latexToSpeech`（412-417 行）对任意字符串一律套用 LaTeX 规则，没有区分纯文本公式/ASCII 运算符。
- **影响范围**：所有缺少 `formula.speech` 且含 ASCII 运算符、连字符标识符、CIDR 前缀、端口斜杠或转义下划线的例题公式；实际主金标实跑讲义 102 条例题公式中 61 条为非 LaTeX 写法（含上述模式），口播稿进入 TTS 后会把含义读错，误导听讲。MEDIA-03（TTS 合成）依赖本模块口播稿，需在 MEDIA-02 修复后复验。
- **严重级别**：P1（阻断 MEDIA-02 验收；影响 MEDIA-03 及后续听讲体验的语义正确性，非崩溃类）。

## 四、复现步骤

> 环境：Windows 11 + Git Bash；Node v22.20.0；pnpm 11.1.3；Postgres 16 已运行于 `localhost:15432`。所有命令工作目录 `H:/ExamGraph`。验收脚本与日志位于 `.tmp/workflow/qa-media02-web10-web14/`（脚本随工作区保留，可直接复跑）。

```bash
cd H:/ExamGraph
pnpm install

# 0) 全量门禁与 schema 一致性（附加检查，原文见 §七）
EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph' EXAMGRAPH_PG_TEST=1 pnpm verify > .tmp/workflow/qa-media02-web10-web14/verify.log 2>&1; echo "VERIFY_EXIT=$?"
pnpm schema:check > .tmp/workflow/qa-media02-web10-web14/schema-check.log 2>&1; echo "SCHEMA_CHECK_EXIT=$?"

# 1) AC1：20 份实际 S8 金标运行讲义 + 20 份 Markdown 注入变体，独立正则检查
pnpm exec tsx .tmp/workflow/qa-media02-web10-web14/media-ac1.ts

# 2) AC2：带 speech 公式、纯 LaTeX 样本与缺少 speech 的实际例题公式逐项比对（预期退出码 2：8 条失败）
pnpm exec tsx .tmp/workflow/qa-media02-web10-web14/media-ac2.ts; echo "AC2_EXIT=$?"

# 3) AC3：10 份讲义口播稿字符数与 TTS 预算估算误差分布
pnpm exec tsx .tmp/workflow/qa-media02-web10-web14/media-ac3.ts

# 4) AC4：10 份讲义连续两次生成，逐份 SHA-256/diff 比对
pnpm exec tsx .tmp/workflow/qa-media02-web10-web14/media-ac4.ts

# 5) AC5：经 AGENT-08 generateLecture 实际讲义入口产出 Lecture，再经 @examgraph/media 公共导出产出口播稿
pnpm exec tsx .tmp/workflow/qa-media02-web10-web14/media-ac5.ts
```

**复现稳定性**：全部为确定性纯函数/桩模型探针，每次必现。AC1/AC3/AC4/AC5 退出码均为 0；AC2 退出码 2（8 条实际讲义公式逐项对照失败）；AC2 的 18/18 带 speech 公式与 9/9 纯 LaTeX 对照在每次运行中都通过。

**最小复现数据**：
- AC1–AC4 输入：`.tmp/workflow/agent08/lectures.json`（AGENT-08 主金标实跑产出的 50 份 Lecture，SHA-256 `fdb82d09cd94b74ab1ab91fb0beb7357d246b25f1f67b57064bd07a40f8370b1`，311393 字节；由 `pnpm agent08:gold` 生成，当前工作区保留）。
- AC5：脚本内联构造的 `DocPage`（同时含 `sp1` 讲义正文块与独有备注块 `note!sp1`，备注带 `latex: 'x^2'` 与 `speech`）、节点与桩 `generateLecture` 响应。
- 复现脚本：`.tmp/workflow/qa-media02-web10-web14/media-ac{1,2,3,4,5}.ts`。

## 五、解决方案

**修复方案 A（推荐）：区分运算符/标识符语境与数据形态，补齐 ASCII 与转义规则**
- 改动文件：`packages/media/src/script.ts`
- 改动内容：
  1. 在 `convertLatex` 主循环中优先识别多字符 ASCII 运算符：`->` → `得到`（与现有 `\to`/`\rightarrow` 一致）、`<-` → `来自`、`!=` → `不等于`、`<=`/`>=` 保持现有；避免被拆成 `减 大于` / `小于 减` / `! 等于`。
  2. 连字符 `-`：仅在数值/项之间视作减号；对字母-连字符-字母的标识符（如 `Wi-Fi`、`access-list`、`End-to-End`、`Hop-by-Hop`、`BGP-4`）保留原文或读作停顿而非"减"；MAC/地址片段 `01-00-5E-...` 不应逐段"减"。
  3. `/`：除现有 IPv4 点分地址后的 CIDR 外，支持独立前缀 `/25`（前面无数字或位于动作边界）与 `协议/端口`（如 `TCP/443`）读作"斜杠"；仅在两侧均为数值表达式时读"除以"。
  4. `\text{...}` 内部对 `\_` 做词内处理：输出空格或保留连接语义（如 `min bandwidth` / "最小带宽"），不要单独吐出 `_` 让 TTS 读下划线。
  5. 建议对 `formula` 做"是否为 LaTeX"判别或先在 S8/提示词约束 `formula` 为合法 LaTeX；无法判定时仍按上述语境规则安全转换，避免把自然语言/配置命令（如 `access-list ...`、`interface ...`）逐符号读成减号。
  6. 补单测：把 `.tmp/workflow/agent08/lectures.json` 中上述 8 条真实公式（以及 `->`/`<-`/`!=`/`/25`/`TCP/443`/`\text{min\_bandwidth}`）固化到 `packages/media/src/script.test.ts`，锁定期望口语文本。
- 关键代码（示意）：
  ```ts
  // 主循环开头
  if (source.startsWith('->', index)) { flush(); pushToken('得到'); index += 2; continue; }
  if (source.startsWith('<-', index)) { flush(); pushToken('来自'); index += 2; continue; }
  if (source.startsWith('!=', index)) { flush(); pushToken('不等于'); index += 2; continue; }
  if (ch === '-') {
    const prev = source[index - 1] ?? '';
    const next = source[index + 1] ?? '';
    if (/[A-Za-z0-9]/.test(prev) && /[A-Za-z0-9]/.test(next)) { buffer += '-'; index += 1; continue; }
    flush(); pushToken('减'); index += 1; continue;
  }
  if (ch === '/') {
    flush();
    const before = tokens.at(-1) ?? '';
    const rest = source.slice(index + 1);
    const dotted = /(?:\d{1,3}\.){3}\d{1,3}$/.test(before);
    const prefix = before === '' || !/\d$/.test(before);
    const slash = dotted || prefix || (/^[\d]+(?:\D|$)/.test(rest) && /^[A-Za-z]+$/.test(before));
    pushToken(slash ? '斜杠' : '除以');
    index += 1; continue;
  }
  ```
- 回归风险：需复核 `\frac{...}{...}`、数值减法 `32 - 26`、CIDR `192.168.0.0/12`、`TCP/443`、`x^2`、`\text{...}`、`\_` 及现有 9 条 LaTeX 样本；`->` 映射与 `\to` 一致可保持"得到"；纯文本 `access-list` 保持原文可能影响去 Markdown 检查（连字符非 Markdown 符号）。
- 预计工作量：4–6 小时（含真实 lectures.json 回归集与单测）。
- **验收复跑清单**：MEDIA-02 AC2（主失败项）；同时回归 AC1/AC3/AC4/AC5；MEDIA-03 启动时以其依赖的 MEDIA-02 口播稿样本复跑。

**无需修复项**：AC1/AC3/AC4/AC5 本轮通过；AC1 的非标准 GFM/HTML 残留在 §八 说明为可选加固，不影响本轮结论。

## 六、证据附录

### AC1

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/workflow/qa-media02-web10-web14/media-ac1.ts
```

**真实输出**

```text
{
  "source": ".tmp/workflow/agent08/lectures.json",
  "sourceCount": 50,
  "scanned": 20,
  "rawViolations": 0,
  "markdownInjectedViolations": 0,
  "keepsMathAll": true,
  "keepsContentAll": true,
  "rawSamples": [
    {
      "index": 0,
      "nodeId": "n-internetwork",
      "chars": 2855,
      "helperMarkdown": false,
      "independentHits": []
    },
    {
      "index": 1,
      "nodeId": "n-l2-switch",
      "chars": 6615,
      "helperMarkdown": false,
      "independentHits": []
    },
    {
      "index": 2,
      "nodeId": "n-router",
      "chars": 5053,
      "helperMarkdown": false,
      "independentHits": []
    }
  ],
  "injectedSamples": [
    {
      "index": 0,
      "nodeId": "n-internetwork",
      "helperMarkdown": false,
      "independentHits": [],
      "keepsMath": true,
      "keepsContent": true
    },
    {
      "index": 1,
      "nodeId": "n-l2-switch",
      "helperMarkdown": false,
      "independentHits": [],
      "keepsMath": true,
      "keepsContent": true
    }
  ]
}
```

**判定**：PASS。20 份实际金标实跑讲义 `rawViolations=0`；20 份注入 Markdown 变体 `markdownInjectedViolations=0`，`keepsMathAll=true`、`keepsContentAll=true`。（额外 GFM/HTML 边界探针见 §八，不属本轮 20 份标准讲义。）

### AC2

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/workflow/qa-media02-web10-web14/media-ac2.ts; echo "AC2_EXIT=$?"
```

**真实输出**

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
    "uniqueSpoken": 100,
    "backslashResidue": 0,
    "latexCommandResidueLectures": 0,
    "commandResidueLectures": [],
    "lecturesWithAnyBackslashInScript": 1,
    "nonCommandBackslashSamples": [
      {
        "nodeId": "n-dns",
        "sample": "The hosts file (/etc/hosts, C:\\Windows\\System32\\drivers\\etc\\hosts) still exists a"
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
  "missingSpeechRealCaseFailures": [
    {
      "nodeId": "n-internetwork",
      "formula": "Wi-Fi 6 != Ethernet",
      "expected": "Wi-Fi 6 不等于 Ethernet（连字符保留，!= 读作不等于）",
      "actualSpan": "Wi 减 Fi 6 ! 等于 Ethernet",
      "appearsInSegment": true,
      "segmentTail": "i-Fi 6 (IEEE 802.11ax), which has different frame formats and speeds compared to wired Ethernet.。Wi 减 Fi 6 ! 等于 Ethernet",
      "reason": "实际把 Wi-Fi 读成 “Wi 减 Fi”，把 != 读成 “! 等于”"
    },
    {
      "nodeId": "n-link-state",
      "formula": "Path R1->R3->R4 cost = 10 + 10 = 20",
      "expected": "Path R1 到 R3 到 R4 cost 等于 10 加 10 等于 20（ASCII -> 表示路径箭头）",
      "actualSpan": "Path R1 减 大于 R3 减 大于 R4 cost 等于 10 加 10 等于 20",
      "appearsInSegment": true,
      "segmentTail": "10。R3 的 LSA 未直接给出，但 R4 的 LSA 显示 R4->R3 代价 10。由于链路双向对称（常见假设），R3->R4 代价也为 10。Path R1 减 大于 R3 减 大于 R4 cost 等于 10 加 10 等于 20",
      "reason": "实际把 -> 读成 “减 大于”"
    },
    {
      "nodeId": "n-vlsm",
      "formula": "/25",
      "expected": "斜杠 25（CIDR 前缀写法，与 192.168.0.0/12 的既有读法一致）",
      "actualSpan": "除以 25",
      "appearsInSegment": true,
      "segmentTail": "首先处理最大的需求：100 个用户。需要至少 100+2=102 个地址。最接近的 2 的幂是 128 (2^7)，因此主机位需要 7 位，前缀长度为 32-7=25。子网大小为 128。第一个子网从 .0 开始。除以 25",
      "reason": "实际把 /25 读成 “除以 25”"
    },
    {
      "nodeId": "n-ipv6-nd",
      "formula": "RA <- Router",
      "expected": "RA 来自 Router（ASCII <- 表示来源，与 \\leftarrow 映射一致）",
      "actualSpan": "RA 小于 减 Router",
      "appearsInSegment": true,
      "segmentTail": "路由器回复 RA (Type 134)，携带前缀 2001:db8:10::/64 和 A 标志。RA 小于 减 Router",
      "reason": "实际把 <- 读成 “小于 减”"
    },
    {
      "nodeId": "n-acl",
      "formula": "access-list 1 permit 172.16.0.0 0.0.255.255",
      "expected": "access-list 1 permit 172.16.0.0 0.0.255.255（标识符连字符保留）",
      "actualSpan": "access 减 list 1 permit 172.16.0.0 0.0.255.255",
      "appearsInSegment": true,
      "segmentTail": " permit statement using a wildcard mask that matches the first two octets.。access 减 list 1 permit 172.16.0.0 0.0.255.255",
      "reason": "实际把 access-list 读成 “access 减 list”"
    },
    {
      "nodeId": "n-rsvp",
      "formula": "Tx -> R1 -> R2 -> {Rx1, Rx2} (PATH)",
      "expected": "Tx 到 R1 到 R2 到 Rx1, Rx2 (PATH)（路径箭头）",
      "actualSpan": "Tx 减 大于 R1 减 大于 R2 减 大于 Rx1, Rx2 (PATH)",
      "appearsInSegment": true,
      "segmentTail": "发送者 Tx 向下游发送 PATH 消息，该消息经过 R1 到达 R2，然后分别从 R2 的两个接口发送给 Rx1 和 Rx2。Tx 减 大于 R1 减 大于 R2 减 大于 Rx1, Rx2 (PATH)",
      "reason": "实际把每个 -> 读成 “减 大于”"
    },
    {
      "nodeId": "n-protocol-port",
      "formula": "TCP/443 \\rightarrow HTTPS",
      "expected": "TCP 端口 443 到 HTTPS（斜杠不是除号）",
      "actualSpan": "TCP 除以 443 得到 HTTPS",
      "appearsInSegment": true,
      "segmentTail": "Consult the port registry. Port 443 over TCP is assigned to HTTPS.。TCP 除以 443 得到 HTTPS",
      "reason": "实际把 TCP/443 读成 “TCP 除以 443”"
    },
    {
      "nodeId": "n-eigrp",
      "formula": "\\text{min\\_bandwidth} = 1,000,000 \\text{ kbps}",
      "expected": "min bandwidth 等于 1,000,000 kbps（转义下划线不应拆成下划线读出）",
      "actualSpan": "min _ bandwidth 等于 1,000,000 kbps",
      "appearsInSegment": true,
      "segmentTail": "tify the minimum bandwidth on the path. All links are 1 Gbps, which is 1,000,000 kbps.。min _ bandwidth 等于 1,000,000 kbps",
      "reason": "实际读成 “min _ bandwidth”"
    }
  ],
  "missingSpeechFailureCount": 8
}
```

**判定**：FAIL。`speechFormulas` 18/18 通过、`latexSamples` 9/9 通过、`backslashResidue=0`、`latexCommandResidueLectures=0`（唯一 `\` 字符是 `n-dns` 讲义正文 Windows 路径 `C:\Windows\System32\drivers\etc\hosts`，非 LaTeX 命令）；但 `missingSpeechFailureCount=8`，8 条真实缺少 speech 的例题公式含义被破坏（见 §三 AC2 失败及上方输出的 `missingSpeechRealCaseFailures`）。

### AC3

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/workflow/qa-media02-web10-web14/media-ac3.ts
```

**真实输出**

```text
{
  "compared": 10,
  "rows": [
    {
      "nodeId": "n-internetwork",
      "scriptCharCount": 2841,
      "budgetChars": 2841,
      "independentSegmentChars": 2841,
      "independentTextChars": 2855,
      "estimatedAudioMs": 710250,
      "errVsCharCount": 0,
      "errVsText": 0.004904,
      "errVsSegments": 0
    },
    {
      "nodeId": "n-l2-switch",
      "scriptCharCount": 6606,
      "budgetChars": 6606,
      "independentSegmentChars": 6606,
      "independentTextChars": 6615,
      "estimatedAudioMs": 1651500,
      "errVsCharCount": 0,
      "errVsText": 0.001361,
      "errVsSegments": 0
    },
    {
      "nodeId": "n-router",
      "scriptCharCount": 5044,
      "budgetChars": 5044,
      "independentSegmentChars": 5044,
      "independentTextChars": 5053,
      "estimatedAudioMs": 1261000,
      "errVsCharCount": 0,
      "errVsText": 0.001781,
      "errVsSegments": 0
    },
    {
      "nodeId": "n-encapsulation",
      "scriptCharCount": 1272,
      "budgetChars": 1272,
      "independentSegmentChars": 1272,
      "independentTextChars": 1286,
      "estimatedAudioMs": 318000,
      "errVsCharCount": 0,
      "errVsText": 0.010886,
      "errVsSegments": 0
    },
    {
      "nodeId": "n-distance-vector",
      "scriptCharCount": 2042,
      "budgetChars": 2042,
      "independentSegmentChars": 2042,
      "independentTextChars": 2058,
      "estimatedAudioMs": 510500,
      "errVsCharCount": 0,
      "errVsText": 0.007775,
      "errVsSegments": 0
    },
    {
      "nodeId": "n-link-state",
      "scriptCharCount": 1527,
      "budgetChars": 1527,
      "independentSegmentChars": 1527,
      "independentTextChars": 1542,
      "estimatedAudioMs": 381750,
      "errVsCharCount": 0,
      "errVsText": 0.009728,
      "errVsSegments": 0
    },
    {
      "nodeId": "n-autonomous-system",
      "scriptCharCount": 1484,
      "budgetChars": 1484,
      "independentSegmentChars": 1484,
      "independentTextChars": 1496,
      "estimatedAudioMs": 371000,
      "errVsCharCount": 0,
      "errVsText": 0.008021,
      "errVsSegments": 0
    },
    {
      "nodeId": "n-tcpip-stack",
      "scriptCharCount": 7653,
      "budgetChars": 7653,
      "independentSegmentChars": 7653,
      "independentTextChars": 7662,
      "estimatedAudioMs": 1913250,
      "errVsCharCount": 0,
      "errVsText": 0.001175,
      "errVsSegments": 0
    },
    {
      "nodeId": "n-ipv4-header",
      "scriptCharCount": 2367,
      "budgetChars": 2367,
      "independentSegmentChars": 2367,
      "independentTextChars": 2381,
      "estimatedAudioMs": 591750,
      "errVsCharCount": 0,
      "errVsText": 0.00588,
      "errVsSegments": 0
    },
    {
      "nodeId": "n-protocol-port",
      "scriptCharCount": 2664,
      "budgetChars": 2664,
      "independentSegmentChars": 2664,
      "independentTextChars": 2678,
      "estimatedAudioMs": 666000,
      "errVsCharCount": 0,
      "errVsText": 0.005228,
      "errVsSegments": 0
    }
  ],
  "distribution": {
    "errVsCharCount": {
      "min": 0,
      "max": 0,
      "mean": 0
    },
    "errVsText": {
      "min": 0.001175,
      "max": 0.010886,
      "mean": 0.005674
    },
    "errVsSegments": {
      "min": 0,
      "max": 0,
      "mean": 0
    }
  },
  "maxErrorLt10Percent": true
}
```

**判定**：PASS。10 份讲义 `budgetChars === scriptCharCount`，`errVsCharCount` min/max/mean 全 0；与含换行 `script.text` 的码点计数误差 max `0.010886`（1.0886%）< 10%；`maxErrorLt10Percent=true`。

### AC4

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/workflow/qa-media02-web10-web14/media-ac4.ts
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
      "bytes": 9786,
      "firstSha256": "21f653188e11120a2d2f53c261bc89730488b292c2d209b272316a637f7c6ba4",
      "secondSha256": "21f653188e11120a2d2f53c261bc89730488b292c2d209b272316a637f7c6ba4",
      "equal": true,
      "diff": ""
    },
    {
      "nodeId": "n-l2-switch",
      "bytes": 20666,
      "firstSha256": "14ee960bd45da6114d0332f8c994260ff1508423679e096e8d73dd2aeb959461",
      "secondSha256": "14ee960bd45da6114d0332f8c994260ff1508423679e096e8d73dd2aeb959461",
      "equal": true,
      "diff": ""
    },
    {
      "nodeId": "n-router",
      "bytes": 15977,
      "firstSha256": "b43e5294386d556b24e01361ba0e27fb12d92570de5cf4496992564ea0fdc784",
      "secondSha256": "b43e5294386d556b24e01361ba0e27fb12d92570de5cf4496992564ea0fdc784",
      "equal": true,
      "diff": ""
    },
    {
      "nodeId": "n-encapsulation",
      "bytes": 5080,
      "firstSha256": "66718ad4bb448abe1800925786d4cc7ff295bdcdb46b79cee706c91153aae46e",
      "secondSha256": "66718ad4bb448abe1800925786d4cc7ff295bdcdb46b79cee706c91153aae46e",
      "equal": true,
      "diff": ""
    },
    {
      "nodeId": "n-distance-vector",
      "bytes": 7560,
      "firstSha256": "a08a138727de8438b79993caed10bd0acb6123008cae23471d37ff18ba1da0a0",
      "secondSha256": "a08a138727de8438b79993caed10bd0acb6123008cae23471d37ff18ba1da0a0",
      "equal": true,
      "diff": ""
    },
    {
      "nodeId": "n-link-state",
      "bytes": 5950,
      "firstSha256": "4aa24a4066058feef7e9d8591bdb9ffe4d1d03c96042bd967b075c4d2fd46ef9",
      "secondSha256": "4aa24a4066058feef7e9d8591bdb9ffe4d1d03c96042bd967b075c4d2fd46ef9",
      "equal": true,
      "diff": ""
    },
    {
      "nodeId": "n-autonomous-system",
      "bytes": 5565,
      "firstSha256": "af8d4f9adff11d793bfac5dcb21bab4001cf490b31956c5a4623710c561e41e9",
      "secondSha256": "af8d4f9adff11d793bfac5dcb21bab4001cf490b31956c5a4623710c561e41e9",
      "equal": true,
      "diff": ""
    },
    {
      "nodeId": "n-tcpip-stack",
      "bytes": 23812,
      "firstSha256": "65d5de6ecf38a58eb33ba8e4d69527dfd0cb8d8b752f1f77933f06c9352ed24b",
      "secondSha256": "65d5de6ecf38a58eb33ba8e4d69527dfd0cb8d8b752f1f77933f06c9352ed24b",
      "equal": true,
      "diff": ""
    },
    {
      "nodeId": "n-ipv4-header",
      "bytes": 8350,
      "firstSha256": "c47b56d102d909c6ea5f0e8f0778733a2493f3b869bb39536013fcb34df6cd3f",
      "secondSha256": "c47b56d102d909c6ea5f0e8f0778733a2493f3b869bb39536013fcb34df6cd3f",
      "equal": true,
      "diff": ""
    },
    {
      "nodeId": "n-protocol-port",
      "bytes": 9243,
      "firstSha256": "61b8af7957c2e4e48c8f4eda80e1ce11145f38ea1ba7981ce7ecd4347e4d837a",
      "secondSha256": "61b8af7957c2e4e48c8f4eda80e1ce11145f38ea1ba7981ce7ecd4347e4d837a",
      "equal": true,
      "diff": ""
    }
  ]
}
```

**判定**：PASS。10 份讲义两次生成 `allEqual=true`、`diffEmpty=true`，每份 `firstSha256 === secondSha256`。

### AC5

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/workflow/qa-media02-web10-web14/media-ac5.ts
```

**真实输出**

```text
{
  "actualEntry": "generateLecture (packages/agent S8) -> buildNarrationScript (@examgraph/media public export)",
  "llmCalls": 1,
  "lectureStatus": "verified",
  "lectureValid": true,
  "lectureContainsNoteSentence": false,
  "scriptContainsNoteSentence": false,
  "scriptContainsNoteSpeech": false,
  "scriptContainsS1Body": true,
  "scriptContainsS1Speech": true,
  "scriptContainsS2Body": true,
  "scriptContainsS3Body": true,
  "scriptContainsS3FormulaSpeech": true,
  "outlineSegmentCount": 3,
  "outlineSegments": [
    "CIDR 前缀。CIDR 前缀决定网络位与主机位的分界。二的 三十二减 p 次方 减二",
    "备注证据段。这一段引用原页备注作为证据，但讲义正文仍须朗读",
    "公式与备注证据。证据仅有备注时，公式仍应转为口语而不是被删掉。x 的平方"
  ],
  "ssmlBreakCount": 7,
  "segmentCount": 8
}
```

**判定**：PASS。实际入口 `generateLecture`（S8，`lectureStatus=verified`，`lectureValid=true`）产出 Lecture 后经 `buildNarrationScript` 产稿：`scriptContainsNoteSentence=false`、`scriptContainsNoteSpeech=false`、三段讲义正文与 `x 的平方` 均在稿中、`outlineSegmentCount=3`、`ssmlBreakCount=7`（8 段间 7 个 400ms 停顿）。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify`（含 PG 集成门控） | PASS（退出码 0） | 命令与完整日志见 §七.1，日志文件 `.tmp/workflow/qa-media02-web10-web14/verify.log` |
| `pnpm schema:check` | PASS（32/32 一致，退出码 0） | 见 §七.2，日志文件 `.tmp/workflow/qa-media02-web10-web14/schema-check.log` |
| 本 feature 公开契约 | PASS | `packages/media/src/index.ts` 仅新增 `SCRIPT_PAUSE_MS/buildNarrationScript/estimateTtsBudget/hasScriptMarkdown/latexToSpeech` 及 5 个类型导出；`packages/schema`、`apps/api`、`packages/engine` 零 diff；`script.ts` 无 `node:*` 导入（见 §七.3） |
| 无密钥入库 | PASS | 改动/新增文件扫描 `NO_SECRET_MATCHES`；`git status` 无 `.env`/凭据文件（§七.3） |
| ADR-3 包边界 | PASS | `pnpm verify` 的 `check:boundaries` 扫描 88 文件 0 违规；`packages/media/src/script.ts` 仅 `import type` 自 `@examgraph/schema`，无 Node IO |
| 依赖/许可（WEB-10 依赖核对） | PASS | `@vue-flow/core@1.48.2`（MIT，含 LICENSE，lockfile 记录上游 deprecated 说明已写入 `docs/upstream-reuse.md`）、`elkjs@0.12.2`（`EPL-2.0 OR GPL-3.0-or-later`，含 LICENSE.md），均由负责人批准并固定于 lockfile；安装状态见 §七.4 |
| 候选自带 Playwright e2e（补充） | PASS（21 passed） | 见 §七.5，日志 `.tmp/workflow/qa-media02-web10-web14/web-e2e.log` |

### 七.1 `pnpm verify` 原文

**执行命令**

```bash
cd H:/ExamGraph
EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph' EXAMGRAPH_PG_TEST=1 pnpm verify > .tmp/workflow/qa-media02-web10-web14/verify.log 2>&1; echo "VERIFY_EXIT=$?"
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
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
packages/media typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
packages/media typecheck: Done
packages/engine typecheck: Done
packages/docparse typecheck: Done
packages/db typecheck: Done
apps/web typecheck$ vue-tsc --noEmit -p tsconfig.json
packages/agent typecheck$ tsc --noEmit -p tsconfig.json
packages/eval typecheck$ tsc --noEmit -p tsconfig.json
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
packages/schema test:    Start at  21:06:05
packages/schema test:    Duration  289ms (import 58%, tests 26%, transform 12%, worker 3%)
packages/schema test: Done
packages/db test$ vitest run
packages/docparse test$ vitest run
packages/engine test$ vitest run
packages/media test$ vitest run
packages/db test:  RUN  v5.1.2 H:/ExamGraph/packages/db
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/packages/engine
packages/media test:  RUN  v5.1.2 H:/ExamGraph/packages/media
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/packages/docparse
packages/media test:  Test Files  5 passed (5)
packages/media test:       Tests  42 passed (42)
packages/media test:    Start at  21:06:05
packages/media test:    Duration  953ms (import 68%, tests 15%, transform 12%, worker 5%)
packages/media test: Done
packages/db test:  Test Files  1 passed | 1 skipped (2)
packages/db test:       Tests  38 passed | 6 skipped (44)
packages/db test:    Start at  21:06:05
packages/db test:    Duration  1.28s (import 96%, transform 2%, worker 2%, tests 1%)
packages/db test: Done
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/docparse test:    Start at  21:06:05
packages/docparse test:    Duration  1.34s (tests 49%, import 41%, transform 7%, worker 3%)
packages/docparse test: Done
packages/engine test:  Test Files  14 passed (14)
packages/engine test:       Tests  207 passed (207)
packages/engine test:    Start at  21:06:05
packages/engine test:    Duration  43.50s (tests 95%, import 3%, transform 1%, worker 1%)
packages/engine test: Done
packages/eval test$ vitest run
apps/web test$ vitest run
packages/agent test$ vitest run
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/packages/eval
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/packages/agent
apps/web test:  RUN  v5.1.2 H:/ExamGraph/apps/web
packages/agent test:  Test Files  16 passed (16)
packages/agent test:       Tests  129 passed (129)
packages/agent test:    Start at  21:06:49
packages/agent test:    Duration  3.85s (import 55%, tests 33%, transform 10%, worker 3%)
packages/agent test: Done
apps/web test:  Test Files  21 passed (21)
apps/web test:       Tests  117 passed (117)
apps/web test:    Start at  21:06:49
apps/web test:    Duration  4.49s (environment 90%, import 5%, tests 3%, transform 1%)
packages/eval test:  Test Files  6 passed (6)
packages/eval test:       Tests  32 passed (32)
packages/eval test:    Start at  21:06:49
packages/eval test:    Duration  4.78s (tests 71%, import 24%, transform 4%, worker 1%)
packages/eval test: Done
apps/web test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/apps/api
apps/api test: {"level":30,"time":1797858416623,"pid":61228,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1797858416627,"pid":61228,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":3.1304000000000087,"msg":"request completed"}
apps/api test:  Test Files  18 passed (18)
apps/api test:       Tests  99 passed (99)
apps/api test:    Start at  21:06:54
apps/api test:    Duration  8.64s (tests 67%, import 29%, transform 4%, worker 1%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph


 Test Files  14 passed (14)
      Tests  115 passed (115)
   Start at  21:07:03
   Duration  6.68s (tests 82%, transform 12%, import 6%)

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
.tmp/strict-KZCO7x/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-KZCO7x/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-KZCO7x/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-KZCO7x/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
```

### 七.2 `pnpm schema:check` 原文

**执行命令**

```bash
cd H:/ExamGraph && pnpm schema:check > .tmp/workflow/qa-media02-web10-web14/schema-check.log 2>&1; echo "SCHEMA_CHECK_EXIT=$?"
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
```

### 七.3 公开契约 / 密钥 / 边界核对原文

**执行命令**

```bash
cd H:/ExamGraph
{
echo '$ git diff --name-status'; git diff --name-status 2>/dev/null;
echo '$ git ls-files --others --exclude-standard'; git ls-files --others --exclude-standard;
echo '$ git diff --stat -- packages/schema apps/api packages/engine'; git diff --stat -- packages/schema apps/api packages/engine;
echo '$ secret scan'; grep -rInE "(sk-[A-Za-z0-9]{16,}|API_KEY\s*[:=]\s*['\"][^'\"]+|BEGIN (RSA|EC|OPENSSH) PRIVATE KEY)" packages/media/src/script.ts packages/media/src/script.test.ts apps/web/src/views/Graph.vue apps/web/src/views/TierList.vue apps/web/src/components/graph apps/web/src/lib/tiers.ts apps/web/e2e/web10.spec.ts apps/web/e2e/web14.spec.ts docs/upstream-reuse.md || echo 'NO_SECRET_MATCHES';
echo '$ media script node imports'; grep -n "from 'node:\|require(" packages/media/src/script.ts || echo 'NO_NODE_IMPORTS';
echo '$ router component imports'; grep -n "views/Graph\|views/TierList\|views/GraphView\|views/ListView" apps/web/src/router/index.ts;
} > .tmp/workflow/qa-media02-web10-web14/contract-audit.log 2>&1
```

**真实输出**

```text
$ git diff --name-status
M	apps/web/e2e/mock-api-server.mjs
M	apps/web/package.json
M	apps/web/src/api/client.test.ts
M	apps/web/src/api/client.ts
M	apps/web/src/router/index.ts
M	apps/web/src/testing/fake-api.ts
D	apps/web/src/views/GraphView.vue
D	apps/web/src/views/ListView.vue
M	docs/upstream-reuse.md
M	packages/media/src/index.ts
M	pnpm-lock.yaml
M	pnpm-workspace.yaml
$ git ls-files --others --exclude-standard
apps/web/e2e/web10.spec.ts
apps/web/e2e/web14.spec.ts
apps/web/src/components/graph/Aggregate.test.ts
apps/web/src/components/graph/Aggregate.ts
apps/web/src/lib/tiers.test.ts
apps/web/src/lib/tiers.ts
apps/web/src/views/Graph.test.ts
apps/web/src/views/Graph.vue
apps/web/src/views/TierList.test.ts
apps/web/src/views/TierList.vue
packages/media/src/script.test.ts
packages/media/src/script.ts
$ git diff --stat -- packages/schema apps/api packages/engine
$ secret scan
NO_SECRET_MATCHES
$ media script node imports
NO_NODE_IMPORTS
$ router component imports
10:import Graph from '../views/Graph.vue';
19:import TierList from '../views/TierList.vue';
```

### 七.4 依赖安装与许可核对原文

**执行命令**

```bash
cd H:/ExamGraph
{
echo '$ pnpm --filter @examgraph/web list --depth 0';
pnpm --filter @examgraph/web list --depth 0;
echo; echo '$ dependency versions/licenses';
for d in "node_modules/.pnpm/@vue-flow+core@1.48.2_vue@3.5.47_typescript@5.9.3_/node_modules/@vue-flow/core" "node_modules/.pnpm/elkjs@0.12.2/node_modules/elkjs"; do
  node -e "const p=require('./$d/package.json'); console.log(p.name+'@'+p.version, 'license='+p.license, 'peer='+JSON.stringify(p.peerDependencies||{}), 'deprecated='+(p.deprecated?'yes':'no'));";
  ls "$d" | grep -i -E 'LICENSE|NOTICE' | sed "s|^|  license-file: |";
done
echo; echo '$ docs/upstream-reuse.md WEB-10 section'; sed -n '/## WEB-10 依赖/,/## 许可与发布/p' docs/upstream-reuse.md;
} > .tmp/workflow/qa-media02-web10-web14/deps-audit.log 2>&1
```

**真实输出**

```text
$ pnpm --filter @examgraph/web list --depth 0
Legend: production dependency, optional only, dev only

@examgraph/web@0.1.0 H:\ExamGraph\apps\web (PRIVATE)
│
│   dependencies:
├── @examgraph/engine@link:../../packages/engine
├── @examgraph/schema@link:../../packages/schema
├── @vue-flow/core@1.48.2
├── elkjs@0.12.2
├── naive-ui@2.45.3
├── pinia@4.1.0
├── vue@3.5.47
├── vue-router@5.6.1
│
│   devDependencies:
├── @playwright/test@1.66.0
├── @vitejs/plugin-vue@6.1.1
├── @vue/test-utils@2.4.6
├── jsdom@28.0.0
├── typescript@5.9.3
├── vite@8.4.1
├── vitest@5.1.2
└── vue-tsc@3.4.1

16 packages

$ dependency versions/licenses
@vue-flow/core@1.48.2 license=MIT peer={"vue":"^3.3.0"} deprecated=no
  license-file: LICENSE
elkjs@0.12.2 license=EPL-2.0 OR GPL-3.0-or-later peer={} deprecated=no
  license-file: LICENSE.md

$ docs/upstream-reuse.md WEB-10 section
## WEB-10 依赖（2026-12-21 负责人批准）

- **@vue-flow/core@1.48.2**（MIT，peer `vue ^3.3.0`，Node 要求来自 d3 系 `>=12`）：`apps/web` 运行时依赖，用于 §6.6 依赖画布渲染。仅消费发布包与公开组件 API，未复制上游源码。发布包已标记 deprecated（上游迁移至 `@xyflow/vue`），本项目固定 1.48.2，未来升级另行核对 API/许可。锁文件解析的传递依赖：`@vueuse/core@10.11.1`、`@vueuse/shared@10.11.1`、`@vueuse/metadata@10.11.1`、`vue-demi@0.14.10`、`@types/web-bluetooth@0.0.20`（MIT），`d3-drag@3.0.1`、`d3-zoom@3.0.1`、`d3-selection@3.0.1`、`d3-interpolate@3.0.2`、`d3-color@3.1.1`、`d3-dispatch@3.0.2`、`d3-ease@3.0.2`、`d3-timer@3.0.2`、`d3-transition@3.0.2`（ISC）。`pnpm-workspace.yaml` 的 `allowBuilds` 允许 `vue-demi` 的既有 postinstall（仅切换 Vue 2/3 入口，Vue 3 默认入口生效）。
- **elkjs@0.12.2**（`EPL-2.0 OR GPL-3.0-or-later`，双许可双选一，无运行时传递依赖）：`apps/web` 运行时依赖，按 §6.6/§5.10 以 layered/RIGHT 布局计算坐标；仅按发布包未修改使用，保留上游 LICENSE 与版权声明，不复制或改写其源码。若后续分发方式变化或需改包，重新评估许可义务。
- 两项均在规格锁定的技术栈内；版本固定由 `pnpm-lock.yaml` 保证，升级须重新核对 Node 下限、Vue peer 范围、传递依赖与许可。

## 许可与发布
```

### 七.5 Playwright e2e 补充原文

**执行命令**

```bash
cd H:/ExamGraph && pnpm --filter @examgraph/web test:e2e > .tmp/workflow/qa-media02-web10-web14/web-e2e.log 2>&1; echo "E2E_EXIT=$?"
```

**真实输出（退出码 `E2E_EXIT=0`）**

```text
$ playwright test
[WebServer] $ vite "--host" "127.0.0.1" "--port" "4273" "--strictPort"

Running 21 tests using 1 worker

  ✓   1 e2e\web01.spec.ts:23:1 › AC1：11 条路由均可达，参数化路由定位到指定资源 (2.0s)
  ✓   2 e2e\web01.spec.ts:46:1 › AC2：断网 5 秒恢复后 SSE 自动重连并补发事件 (6.4s)
  ✓   3 e2e\web01.spec.ts:61:1 › AC3：接口 500 统一 toast，无未捕获异常 (510ms)
  ✓   4 e2e\web02-web04.spec.ts:9:1 › WEB-02 AC1/AC2：拒绝隐私告知无请求；确认后授权落 settings，2 pptx + 1 pdf 合并为一门课 (1.1s)
  ✓   5 e2e\web02-web04.spec.ts:101:1 › WEB-02 AC3：上传 .ppt 旧格式给出「请另存为 .pptx」可读错误且不发起上传 (456ms)
  ✓   6 e2e\web02-web04.spec.ts:116:1 › WEB-04 AC1–AC3：目标分联动 p′/margin、预算下限校验、保存后刷新仍在 (913ms)
  ✓   7 e2e\web03-web05.spec.ts:9:1 › WEB-03 AC1–AC3：阶段/节点去重/最终图谱对齐/用量/资产/游标，刷新后全量重放恢复 (747ms)
  ✓   8 e2e\web03-web05.spec.ts:51:1 › WEB-05 AC1/AC3：按章分组 3×3 题、一次一屏、进度/剩余题数、服务端判分后初始化掌握度 (1.2s)
  ✓   9 e2e\web03-web05.spec.ts:125:1 › WEB-05 AC2：跳过微测手动选红/黄/绿写入 source=manual 的 0.15/0.55/0.90 (607ms)
  ✓  10 e2e\web06.spec.ts:25:1 › WEB-06 AC1：不可达告警条出现，点击「增加每日时长」参数变化并重算 (562ms)
  ✓  11 e2e\web06.spec.ts:63:1 › WEB-06 AC1：点击「降低目标分」把目标分 80→60 并同步参数 (563ms)
  ✓  12 e2e\web06.spec.ts:87:1 › WEB-06 AC2：每张卡片徽章与 modes[0] 一致，自动比对不一致数 0 (506ms)
  ✓  13 e2e\web06.spec.ts:117:1 › WEB-06 AC3：写入完成并重算，1 秒内刷新任务/横幅，锁定项保留且数值一致 (586ms)
  ✓  14 e2e\web06.spec.ts:176:1 › WEB-06 AC4：音频未就绪标注灰点与提示，开始学习进入对应节点路由 (756ms)
  ✓  15 e2e\web06.spec.ts:209:1 › WEB-06 按天学习会话：连续同类合并仍保留每个任务节点入口 (437ms)
  ✓  16 e2e\web10.spec.ts:10:1 › WEB-10 AC1：80 节点画布首次渲染 < 1.5 秒 (750ms)
  ✓  17 e2e\web10.spec.ts:26:1 › WEB-10 AC2：点击节点只高亮正确的上下游集合（3 组断言集合相等） (772ms)
  ✓  18 e2e\web10.spec.ts:50:1 › WEB-10 AC3/聚合：章级聚合、下钻节级与往返切换不丢选中态 (928ms)
  ✓  19 e2e\web14.spec.ts:23:1 › WEB-14 AC1：dry-run 预览的耗时增量、被挤出任务与分差与确认后实际一致 (709ms)
  ✓  20 e2e\web14.spec.ts:92:1 › WEB-14 AC2：取消纳入不改变已有用户状态或计划 (682ms)
  ✓  21 e2e\web14.spec.ts:137:1 › WEB-14 AC3：暂缓项都带三种原因之一，且展示依据/置信度/风险 (521ms)

  21 passed (25.9s)
```

## 八、规格疑问与观察（可选）

1. **AC1 的 Markdown 范围**：`feature_list.json` 写"输出文本不含任何 Markdown 符号"，未界定是否包含 GFM 表格、引用式链接、HTML 标签与任务列表。本轮 20 份标准讲义（含标题/列表/强调/代码/引用/链接/删除线）违例 0，判 PASS；但独立边界探针 `pnpm exec tsx .tmp/workflow/qa-media02-web10-web14/md-probe.ts` 显示 `| 列1 | 列2 |`、`[RFC][r1]`、`<https://...>`、`<b>`、`- [x]` 会残留（输出见 `.tmp/workflow/qa-media02-web10-web14/md-probe.log`）。建议明确范围；若要求完整 CommonMark/GFM 清洗，可将上述规则纳入 `stripMarkdown` 并要求复跑 AC1。
2. **`formula` 字段与字符集契约**：§3.4 schema 注释称 `formula` 为 LaTeX，但 AGENT-08 实跑 50 份讲义中 102 条例题 `formula` 有 61 条不是 LaTeX（含 `->`、`Wi-Fi`、`/25`、`access-list` 等）。这导致 AC2"按已知 LaTeX 规则"与"缺少 speech 的例题公式朗读正确"在真实数据上冲突。建议二选一明确：(a) 在 S8 校验/提示词约束 `formula` 为合法 LaTeX（或要求模型同时给出 `speech`）；(b) MEDIA-02 接受纯文本/ASCII 公式并定义其口语规则（本轮按 AC2 的"保留含义"判定 FAIL）。需负责人裁决。
3. **AC5 "实际讲义入口"**：仓库当前无 `/lectures/:nodeId` 口播稿 API 路由；本轮按"AGENT-08 `generateLecture`（实际讲义生成入口）→ `@examgraph/media` 公共导出 `buildNarrationScript`"验证。若后续要求在 API worker 持久化口播稿，应由 MEDIA-03/API 批次接线并在对应 AC 复验。

## 九、结论摘要

MEDIA-02 round 1 总判定 **FAIL**：AC1/AC3/AC4/AC5 通过，AC2 因实际金标讲义中缺少 speech 的例题公式被逐字符误读（`->`→"减 大于"、`/25`→"除以 25"、`Wi-Fi`→"Wi 减 Fi"、`!=`→"! 等于" 等 8 类确认失败）判 FAIL。批次附加检查全过（`pnpm verify` 退出 0、`pnpm schema:check` 32/32、边界 88 文件 0 违规、无密钥、依赖许可记录齐全）。下一步请按 §五方案修复 `packages/media/src/script.ts` 的 `convertLatex`，补真实公式回归用例后开 round 2 由全新验收方复验；MEDIA-03 依赖本模块口播稿，需在修复后复跑。
