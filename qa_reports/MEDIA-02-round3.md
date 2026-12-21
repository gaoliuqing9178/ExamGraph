# 验收报告 · MEDIA-02

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | MEDIA-02 |
| feature_title | 口播稿生成：从 Lecture 派生可朗读文本，去 Markdown、公式转口语、插引导语与停顿。 |
| 轮次 | round 3 |
| **本期项目进展日期** | **2026-12-21 / T10** |
| 报告生成时间 | 2026-12-21 21:37 |
| 代码基线 | dev HEAD `824d2051866266076f1174f8436ae64572eaa855` + 当前工作区未提交候选变更（`git status -sb` 与 `git diff` 当前内容；`packages/media/src/script.ts`、`packages/media/src/script.test.ts` 为新增候选，`packages/media/src/index.ts` 新增 MEDIA-02 导出；已核对 `packages/schema`、`apps/api`、`packages/engine` 零差异）。验收方只写 `.tmp/workflow/qa-media02-r3/` 探针/日志与本报告，未修改候选源码、测试断言、规格、`qa_reports/INDEX.md` 或历史报告。 |
| 验收方 | QA-MEDIA02-R3（独立验收子代理，全新上下文，未参与实现） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 20 份实际金标讲义 + 20 份 Markdown 注入变体经独立正则检查违例数均为 0，`hasScriptMarkdown=false`，正文标记与 `a*b`/`x_1` 保留（§六 AC1）。 |
| AC2 | PASS | 带 speech 公式 18/18 原样进入稿件；102 条例题公式（100 条唯一）`backslashResidue=0`、`commandResidue=0`；10/10 已知 LaTeX 对照与 16/16 真实/观察公式逐项匹配期望口语，round 1/2 的 12 条误读用例全部通过（§六 AC2）。 |
| AC3 | PASS | 10 份讲义 `estimateTtsBudget(script).chars === script.charCount`，误差 min/max/mean 全 0；与含换行 `script.text` 码点计数误差 max 1.0886%（< 10%）（§六 AC3）。 |
| AC4 | PASS | 10 份讲义两次生成 JSON 字节完全一致、逐份 SHA-256 相同、`firstDiffAt=-1`；附加全量 50 份 `all50Equal=true`（§六 AC4）。 |
| AC5 | PASS | 经 AGENT-08 `generateLecture` 实际入口生成 Lecture 后经 `@examgraph/media` 公共导出 `buildNarrationScript` 产稿：稿件含全部 3 段讲义正文、公式口语与 10 个 400ms 停顿；原页独有备注句与备注 speech 均未出现；仅有备注证据的正文段仍被朗读；非备注公式块 `DocBlock.speech` 生效且备注块 speech 未被采用（§六 AC5）。 |

> 总判定规则（不可协商）：全部 AC 为 PASS 且附加检查全过 → `PASS`。本轮 AC1–AC5 全部 PASS，批次附加检查全过 → 总判定 `PASS`。

## 三、通过 / 失败原因

全部 AC 达成。本轮未发现 FAIL 或 BLOCKED 项；各 AC 的期望与实际对照见 §六对应证据附录。

## 四、复现步骤

> 环境：Windows 11 + Git Bash；Node v22.20.0；pnpm 11.1.3；Postgres 16 已运行于 `localhost:15432`。工作目录均为 `H:/ExamGraph`。探针脚本与日志保留在 `.tmp/workflow/qa-media02-r3/`，可直接复跑。

```bash
cd H:/ExamGraph
pnpm install

# 0) 全量门禁与 schema 一致性（原文见 §七）
EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph' EXAMGRAPH_PG_TEST=1 pnpm verify > .tmp/workflow/qa-media02-r3/verify.log 2>&1; echo "VERIFY_EXIT=$?"
pnpm schema:check > .tmp/workflow/qa-media02-r3/schema-check.log 2>&1; echo "SCHEMA_CHECK_EXIT=$?"

# 1) AC1：20 份实际金标讲义 + 20 份 Markdown 注入变体，独立正则检查
pnpm exec tsx .tmp/workflow/qa-media02-r3/ac1.ts > .tmp/workflow/qa-media02-r3/ac1.log 2>&1; echo "AC1_EXIT=$?"; cat .tmp/workflow/qa-media02-r3/ac1.log

# 2) AC2：带 speech 公式、LaTeX 对照、102 条例题公式命令残留与 16 条期望口语逐项对照
pnpm exec tsx .tmp/workflow/qa-media02-r3/ac2.ts > .tmp/workflow/qa-media02-r3/ac2.log 2>&1; echo "AC2_EXIT=$?"; cat .tmp/workflow/qa-media02-r3/ac2.log

# 3) AC3：10 份讲义口播稿字符数与 TTS 预算估算误差分布
pnpm exec tsx .tmp/workflow/qa-media02-r3/ac3.ts > .tmp/workflow/qa-media02-r3/ac3.log 2>&1; echo "AC3_EXIT=$?"; cat .tmp/workflow/qa-media02-r3/ac3.log

# 4) AC4：10 份讲义连续两次生成，逐份 SHA-256/逐字符 diff 比对（另跑 50 份）
pnpm exec tsx .tmp/workflow/qa-media02-r3/ac4.ts > .tmp/workflow/qa-media02-r3/ac4.log 2>&1; echo "AC4_EXIT=$?"; cat .tmp/workflow/qa-media02-r3/ac4.log

# 5) AC5：经 AGENT-08 generateLecture 实际讲义入口产出 Lecture，再经 @examgraph/media 公共导出产出口播稿
pnpm exec tsx .tmp/workflow/qa-media02-r3/ac5.ts > .tmp/workflow/qa-media02-r3/ac5.log 2>&1; echo "AC5_EXIT=$?"; cat .tmp/workflow/qa-media02-r3/ac5.log
```

**复现稳定性**：全部为确定性纯函数/桩模型探针，每次必现。本次 AC1–AC5 退出码均为 0（`AC1_EXIT=0`、`AC2_EXIT=0`、`AC3_EXIT=0`、`AC4_EXIT=0`、`AC5_EXIT=0`）。

**最小复现数据**：
- AC1–AC4 输入：`.tmp/workflow/agent08/lectures.json`（AGENT-08 主金标实跑产出的 50 份 Lecture，SHA-256 `fdb82d09cd94b74ab1ab91fb0beb7357d246b25f1f67b57064bd07a40f8370b1`，311393 字节；由 `pnpm agent08:gold` 生成，当前工作区保留）。
- AC5：`ac5.ts` 内联构造的 `DocPage`（同一页同时含 `p7-body`/`p7-f1`/`p7-f2` 讲义正文与公式块、独有备注块 `note!page7`，备注带 `latex: 'z^4'` 与 `speech`）、节点与桩 `generateLecture` 响应。
- 复现脚本：`.tmp/workflow/qa-media02-r3/ac{1,2,3,4,5}.ts`。

## 五、解决方案

**无需修复**：AC1–AC5 与批次附加检查全部通过，本轮未发现需要修复的缺陷。
- 改动文件：无
- 改动内容：无
- 回归风险：无新增风险；后续改动 `packages/media/src/script.ts` 时需复跑 AC1–AC5 与全量 `pnpm verify`。
- 验收复跑清单（后续回归时）：MEDIA-02 AC1–AC5；MEDIA-03 启动时以其依赖的本模块口播稿样本复跑。
- 观察（不影响本轮判定）：`packages/media/src/script.ts` 对 `!` 开头的 ACL 配置行（`! Implicit: access-list ...`）保留 `!` 原字符，未读作“感叹号”；`Rx1 -> R2 (RESV_1)` 转换结果在右括号前有一个空格（`RESV 下标 1 )`）。两者均不改变语义、无命令残留，不作为 FAIL 依据；如需更自然的口语可后续迭代。

## 六、证据附录

### AC1

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/workflow/qa-media02-r3/ac1.ts > .tmp/workflow/qa-media02-r3/ac1.log 2>&1; echo "AC1_EXIT=$?"; cat .tmp/workflow/qa-media02-r3/ac1.log
```

**真实输出（退出码 `AC1_EXIT=0`）**

```text
{
  "source": ".tmp/workflow/agent08/lectures.json",
  "sourceCount": 50,
  "scanned": 20,
  "rawViolations": 0,
  "injectedViolations": 0,
  "keepsMarkerAll": true,
  "keepsMathAll": true,
  "rawSamples": [
    {
      "index": 0,
      "nodeId": "n-internetwork",
      "chars": 2830,
      "independentHits": [],
      "helperMarkdown": false
    },
    {
      "index": 1,
      "nodeId": "n-l2-switch",
      "chars": 6606,
      "independentHits": [],
      "helperMarkdown": false
    },
    {
      "index": 2,
      "nodeId": "n-router",
      "chars": 5044,
      "independentHits": [],
      "helperMarkdown": false
    },
    {
      "index": 3,
      "nodeId": "n-encapsulation",
      "chars": 1272,
      "independentHits": [],
      "helperMarkdown": false
    },
    {
      "index": 4,
      "nodeId": "n-distance-vector",
      "chars": 2041,
      "independentHits": [],
      "helperMarkdown": false
    }
  ],
  "injectedSamples": [
    {
      "index": 0,
      "nodeId": "n-internetwork",
      "independentHits": [],
      "helperMarkdown": false,
      "keepsMarker": true,
      "keepsMath": true
    },
    {
      "index": 1,
      "nodeId": "n-l2-switch",
      "independentHits": [],
      "helperMarkdown": false,
      "keepsMarker": true,
      "keepsMath": true
    },
    {
      "index": 2,
      "nodeId": "n-router",
      "independentHits": [],
      "helperMarkdown": false,
      "keepsMarker": true,
      "keepsMath": true
    },
    {
      "index": 3,
      "nodeId": "n-encapsulation",
      "independentHits": [],
      "helperMarkdown": false,
      "keepsMarker": true,
      "keepsMath": true
    },
    {
      "index": 4,
      "nodeId": "n-distance-vector",
      "independentHits": [],
      "helperMarkdown": false,
      "keepsMarker": true,
      "keepsMath": true
    }
  ]
}
```

**判定**：PASS。20 份实际金标讲义 `rawViolations=0`，20 份注入 Markdown 变体 `injectedViolations=0`，`keepsMarkerAll=true`、`keepsMathAll=true`，全部样本 `helperMarkdown=false`。

### AC2

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/workflow/qa-media02-r3/ac2.ts > .tmp/workflow/qa-media02-r3/ac2.log 2>&1; echo "AC2_EXIT=$?"; cat .tmp/workflow/qa-media02-r3/ac2.log
```

**真实输出（退出码 `AC2_EXIT=0`）**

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
    }
  ],
  "speechFailures": [],
  "stepFormulas": {
    "total": 102,
    "unique": 100,
    "backslashResidue": 0,
    "commandResidue": 0,
    "lecturesWithBackslashInScript": 1,
    "scriptBackslash": [
      {
        "nodeId": "n-dns",
        "snippet": "osts file (/etc/hosts, C:\\Windows\\System32\\drivers\\etc\\hosts) still exi"
      }
    ]
  },
  "latexSamples": {
    "total": 10,
    "pass": 10,
    "failures": []
  },
  "expectedCases": [
    {
      "nodeId": "n-internetwork",
      "formula": "Wi-Fi 6 != Ethernet",
      "expected": "Wi-Fi 6 不等于 Ethernet",
      "actual": "Wi-Fi 6 不等于 Ethernet",
      "pass": true,
      "inFixture": true,
      "appearsInScript": true
    },
    {
      "nodeId": "n-link-state",
      "formula": "Path R1->R3->R4 cost = 10 + 10 = 20",
      "expected": "Path R1 得到 R3 得到 R4 cost 等于 10 加 10 等于 20",
      "actual": "Path R1 得到 R3 得到 R4 cost 等于 10 加 10 等于 20",
      "pass": true,
      "inFixture": true,
      "appearsInScript": true
    },
    {
      "nodeId": "n-vlsm",
      "formula": "/25",
      "expected": "斜杠 25",
      "actual": "斜杠 25",
      "pass": true,
      "inFixture": true,
      "appearsInScript": true
    },
    {
      "nodeId": "n-ipv6-nd",
      "formula": "RA <- Router",
      "expected": "RA 来自 Router",
      "actual": "RA 来自 Router",
      "pass": true,
      "inFixture": true,
      "appearsInScript": true
    },
    {
      "nodeId": "n-acl",
      "formula": "access-list 1 permit 172.16.0.0 0.0.255.255",
      "expected": "access-list 1 permit 172.16.0.0 0.0.255.255",
      "actual": "access-list 1 permit 172.16.0.0 0.0.255.255",
      "pass": true,
      "inFixture": true,
      "appearsInScript": true
    },
    {
      "nodeId": "n-rsvp",
      "formula": "Tx -> R1 -> R2 -> {Rx1, Rx2} (PATH)",
      "expected": "Tx 得到 R1 得到 R2 得到 Rx1, Rx2 (PATH)",
      "actual": "Tx 得到 R1 得到 R2 得到 Rx1, Rx2 (PATH)",
      "pass": true,
      "inFixture": true,
      "appearsInScript": true
    },
    {
      "nodeId": "n-protocol-port",
      "formula": "TCP/443 \\rightarrow HTTPS",
      "expected": "TCP 斜杠 443 得到 HTTPS",
      "actual": "TCP 斜杠 443 得到 HTTPS",
      "pass": true,
      "inFixture": true,
      "appearsInScript": true
    },
    {
      "nodeId": "n-eigrp",
      "formula": "\\text{min\\_bandwidth} = 1,000,000 \\text{ kbps}",
      "expected": "min bandwidth 等于 1,000,000 kbps",
      "actual": "min bandwidth 等于 1,000,000 kbps",
      "pass": true,
      "inFixture": true,
      "appearsInScript": true
    },
    {
      "nodeId": "n-six-steps",
      "formula": "Frame: dst_MAC=X, IP_dst=B, TTL=64",
      "expected": "Frame: dst MAC 等于 X, IP dst 等于 B, TTL 等于 64",
      "actual": "Frame: dst MAC 等于 X, IP dst 等于 B, TTL 等于 64",
      "pass": true,
      "inFixture": true,
      "appearsInScript": true
    },
    {
      "nodeId": "n-rsvp",
      "formula": "Merge at R2: RESV_1 + RESV_2 -> RESV_merged",
      "expected": "Merge at R2: RESV 下标 1 加 RESV 下标 2 得到 RESV merged",
      "actual": "Merge at R2: RESV 下标 1 加 RESV 下标 2 得到 RESV merged",
      "pass": true,
      "inFixture": true,
      "appearsInScript": true
    },
    {
      "nodeId": "n-rsvp",
      "formula": "R2 -> R1 -> Tx (RESV_merged)",
      "expected": "R2 得到 R1 得到 Tx (RESV merged)",
      "actual": "R2 得到 R1 得到 Tx (RESV merged)",
      "pass": true,
      "inFixture": true,
      "appearsInScript": true
    },
    {
      "nodeId": "n-multicast-basics",
      "formula": "Prefix = 01-00-5E-0...",
      "expected": "Prefix 等于 01-00-5E-0...",
      "actual": "Prefix 等于 01-00-5E-0...",
      "pass": true,
      "inFixture": true,
      "appearsInScript": true
    },
    {
      "nodeId": "n-encapsulation",
      "formula": "Data Field Range: 46 - 1500 bytes",
      "expected": "Data Field Range: 46 到 1500 bytes",
      "actual": "Data Field Range: 46 到 1500 bytes",
      "pass": true,
      "inFixture": true,
      "appearsInScript": true
    },
    {
      "nodeId": "n-vlsm",
      "formula": "172.16.20.1 - 172.16.20.126",
      "expected": "172.16.20.1 到 172.16.20.126",
      "actual": "172.16.20.1 到 172.16.20.126",
      "pass": true,
      "inFixture": true,
      "appearsInScript": true
    },
    {
      "nodeId": "n-demux",
      "formula": "\\text{EtherType} = 0\\text{x}0800 \\rightarrow \\text{IPv4}",
      "expected": "EtherType 等于 0x0800 得到 IPv4",
      "actual": "EtherType 等于 0x0800 得到 IPv4",
      "pass": true,
      "inFixture": true,
      "appearsInScript": true
    },
    {
      "nodeId": "n-ospf-overview",
      "formula": "Reference BW = 10^8, Interface BW = 10^{10}",
      "expected": "Reference BW 等于 10 的 8 次方, Interface BW 等于 10 的 10 次方",
      "actual": "Reference BW 等于 10 的 8 次方, Interface BW 等于 10 的 10 次方",
      "pass": true,
      "inFixture": true,
      "appearsInScript": true
    }
  ],
  "expectedCaseFailures": 0,
  "suspicious": [
    {
      "formula": "\\frac{10,000,000}{1,000,000} = 10",
      "spoken": "10,000,000 除以 1,000,000 等于 10",
      "flags": [
        "chuyi-number"
      ]
    },
    {
      "formula": "\\frac{30}{10} = 3",
      "spoken": "30 除以 10 等于 3",
      "flags": [
        "chuyi-number"
      ]
    },
    {
      "formula": "Cost = \\frac{10^8}{10^{10}}",
      "spoken": "Cost 等于 10 的 8 次方 除以 10 的 10 次方",
      "flags": [
        "chuyi-number"
      ]
    },
    {
      "formula": "New Cost = \\frac{10^{11}}{10^{10}} = 10",
      "spoken": "New Cost 等于 10 的 11 次方 除以 10 的 10 次方 等于 10",
      "flags": [
        "chuyi-number"
      ]
    }
  ],
  "allUniqueConversions": [
    "Wi-Fi 6 != Ethernet => Wi-Fi 6 不等于 Ethernet",
    "Switch: MAC-based => Switch: MAC-based",
    "Router: IP-based => Router: IP-based",
    "IP End-to-End => IP End-to-End",
    "Data Field Range: 46 - 1500 bytes => Data Field Range: 46 到 1500 bytes",
    "IP Packet Size = 1500 bytes => IP Packet Size 等于 1500 bytes",
    "1500 <= 1500 => 1500 小于等于 1500",
    "No Fragmentation Required => No Fragmentation Required",
    "R1: A = \\infty => R1: A 等于 无穷",
    "R3 \\to R2: A=3 via R3 => R3 得到 R2: A 等于 3 via R3",
    "R2 accepts R3's route because R1's route is down. => R2 accepts R3's route because R1's route is down.",
    "R2: A = 4 via R3; R2 \\to R3: A=4 via R2 => R2: A 等于 4 via R3; R2 得到 R3: A 等于 4 via R2",
    "R3: A = 5 via R2 => R3: A 等于 5 via R2",
    "Metric increases: 4, 5, 6, ..., \\infty => Metric increases: 4, 5, 6,..., 无穷",
    "Dist(R1)=0 => Dist(R1) 等于 0",
    "Current Path to R4 via direct link = 50 => Current Path to R4 via direct link 等于 50",
    "Path R1->R3->R4 cost = 10 + 10 = 20 => Path R1 得到 R3 得到 R4 cost 等于 10 加 10 等于 20",
    "min(50, 20) = 20 => min(50, 20) 等于 20",
    "Next Hop: R3, Metric: 20 => Next Hop: R3, Metric: 20",
    "64512 \\in [64512, 65534] => 64512 属于 [64512, 65534]",
    "IGP = OSPF => IGP 等于 OSPF",
    "EGP = BGP-4 => EGP 等于 BGP-4",
    "1 \\text{ word} = 32 \\text{ bits} = 4 \\text{ bytes} => 1 word 等于 32 bits 等于 4 bytes",
    "7 \\times 4 \\text{ bytes} = 28 \\text{ bytes} => 7 乘以 4 bytes 等于 28 bytes",
    "28 \\text{ bytes} - 20 \\text{ bytes} = 8 \\text{ bytes} => 28 bytes 减 20 bytes 等于 8 bytes",
    "Protocol = 6 \\rightarrow TCP => Protocol 等于 6 得到 TCP",
    "Port = 443 => Port 等于 443",
    "TCP/443 \\rightarrow HTTPS => TCP 斜杠 443 得到 HTTPS",
    "\\text{EtherType} = 0\\text{x}0800 \\rightarrow \\text{IPv4} => EtherType 等于 0x0800 得到 IPv4",
    "\\text{Protocol Field} = 17 \\rightarrow \\text{UDP} => Protocol Field 等于 17 得到 UDP",
    "\\text{Destination Port} = 53 \\rightarrow \\text{DNS Service} => Destination Port 等于 53 得到 DNS Service",
    "\\text{Delivery to Application: DNS} => Delivery to Application: DNS",
    "n = 26 => n 等于 26",
    "host\\ bits = 32 - 26 = 6 => host bits 等于 32 减 26 等于 6",
    "total\\ addresses = 2^6 = 64 => total addresses 等于 2 的 6 次方 等于 64",
    "usable\\ hosts = 64 - 2 = 62 => usable hosts 等于 64 减 2 等于 62",
    "/25 => 斜杠 25",
    "172.16.20.1 - 172.16.20.126 => 172.16.20.1 到 172.16.20.126",
    "/26 => 斜杠 26",
    "172.16.20.129 - 172.16.20.190 => 172.16.20.129 到 172.16.20.190",
    "/30 => 斜杠 30",
    "172.16.20.193 - 172.16.20.194 => 172.16.20.193 到 172.16.20.194",
    "172.16.128.7 \\ AND \\ 255.255.255.0 = 172.16.128.0 => 172.16.128.7 AND 255.255.255.0 等于 172.16.128.0",
    "172.16.128.2 \\ AND \\ 255.255.255.0 = 172.16.128.0 => 172.16.128.2 AND 255.255.255.0 等于 172.16.128.0",
    "172.16.128.0 = 172.16.128.0 \\rightarrow LOCAL => 172.16.128.0 等于 172.16.128.0 得到 LOCAL",
    "172.16.64.2 \\ AND \\ 255.255.255.0 = 172.16.64.0 => 172.16.64.2 AND 255.255.255.0 等于 172.16.64.0",
    "172.16.64.0 \\neq 172.16.128.0 \\rightarrow REMOTE => 172.16.64.0 不等于 172.16.128.0 得到 REMOTE",
    "172.16.100.1 \\text{ AND } /16 = 172.16.0.0 => 172.16.100.1 AND 斜杠 16 等于 172.16.0.0",
    "Frame: dst_MAC=X, IP_dst=B, TTL=64 => Frame: dst MAC 等于 X, IP dst 等于 B, TTL 等于 64",
    "Lookup: Route to B via W => Lookup: Route to B via W",
    "Frame: dst_MAC=W, IP_dst=B, TTL=63 => Frame: dst MAC 等于 W, IP dst 等于 B, TTL 等于 63",
    "Check: B in connected subnet => Check: B in connected subnet",
    "Frame: dst_MAC=B, IP_dst=B, TTL=63 => Frame: dst MAC 等于 B, IP dst 等于 B, TTL 等于 63",
    "Delivery: Accept packet => Delivery: Accept packet",
    "172.16.27.23 \\text{ AND } 255.255.255.0 = 172.16.27.0 => 172.16.27.23 AND 255.255.255.0 等于 172.16.27.0",
    "\\text{Next Hop} = 172.16.26.2 \\text{ (Router W)} => Next Hop 等于 172.16.26.2 (Router W)",
    "\\text{New TTL} = 64 - 1 = 63 => New TTL 等于 64 减 1 等于 63",
    "63 > 1 => 63 大于 1",
    "Frame \\rightarrow IP Packet => Frame 得到 IP Packet",
    "Next Hop = Host B => Next Hop 等于 Host B",
    "ARP Cache Lookup / Broadcast => ARP Cache Lookup 斜杠 Broadcast",
    "TTL_{new} = TTL_{old} - 1 = 62 => TTL 下标 new 等于 TTL 下标 old 减 1 等于 62",
    "Protocol Field \\rightarrow Transport Layer => Protocol Field 得到 Transport Layer",
    "\\text{min\\_bandwidth} = 1,000,000 \\text{ kbps} => min bandwidth 等于 1,000,000 kbps",
    "\\frac{10,000,000}{1,000,000} = 10 => 10,000,000 除以 1,000,000 等于 10",
    "\\frac{30}{10} = 3 => 30 除以 10 等于 3",
    "10 + 3 = 13 => 10 加 3 等于 13",
    "256 \\times 13 = 3,328 => 256 乘以 13 等于 3,328",
    "Metric_{R3 \\to RIP} = 1 => Metric 下标 R3 得到 RIP 等于 1",
    "Metric_{R2} = Metric_{R3 \\to RIP} + 1 = 1 + 1 = 2 => Metric 下标 R2 等于 Metric 下标 R3 得到 RIP 加 1 等于 1 加 1 等于 2",
    "Metric_{R1} = Metric_{R2} + 1 = 2 + 1 = 3 => Metric 下标 R1 等于 Metric 下标 R2 加 1 等于 2 加 1 等于 3",
    "Reference BW = 10^8, Interface BW = 10^{10} => Reference BW 等于 10 的 8 次方, Interface BW 等于 10 的 10 次方",
    "Cost = \\frac{10^8}{10^{10}} => Cost 等于 10 的 8 次方 除以 10 的 10 次方",
    "Cost = 0.01 \\approx 1 => Cost 等于 0.01 约等于 1",
    "New Ref BW = 10^{11}, Interface BW = 10^{10} => New Ref BW 等于 10 的 11 次方, Interface BW 等于 10 的 10 次方",
    "New Cost = \\frac{10^{11}}{10^{10}} = 10 => New Cost 等于 10 的 11 次方 除以 10 的 10 次方 等于 10",
    "access-list 1 permit 172.16.0.0 0.0.255.255 => access-list 1 permit 172.16.0.0 0.0.255.255",
    "! Implicit: access-list 1 deny 0.0.0.0 255.255.255.255 => ! Implicit: access-list 1 deny 0.0.0.0 255.255.255.255",
    "interface Ethernet0\n ip access-group 1 out => interface Ethernet0 ip access-group 1 out",
    "interface Ethernet1\n ip access-group 1 out => interface Ethernet1 ip access-group 1 out",
    "3.4 \\times 10^{38} => 3.4 乘以 10 的 38 次方",
    "\\approx 6.7 \\times 10^{23} \\text{ per m}^2 => 约等于 6.7 乘以 10 的 23 次方 per m 的平方",
    "IPv6 Header.NextHeader = 0 => IPv6 Header.NextHeader 等于 0",
    "Hop-by-Hop.NextHeader = 44 => Hop-by-Hop.NextHeader 等于 44",
    "Fragment.NextHeader = 6 => Fragment.NextHeader 等于 6",
    "2001:db8:0:0:0:0:0:1 => 2001:db8:0:0:0:0:0:1",
    "2001:db8::1 => 2001:db8::1",
    "fe80:: + IID => fe80:: 加 IID",
    "RS -> ff02::2 => RS 得到 ff02::2",
    "RA <- Router => RA 来自 Router",
    "Global Addr = Prefix + IID => Global Addr 等于 Prefix 加 IID",
    "239.1.1.1 \\rightarrow \\dots 00000001\\ 00000001\\ 00000001 => 239.1.1.1 得到 省略 00000001 00000001 00000001",
    "Lower\\ 23\\ bits = 00000001\\ 00000001\\ 00000001 => Lower 23 bits 等于 00000001 00000001 00000001",
    "Prefix = 01-00-5E-0... => Prefix 等于 01-00-5E-0...",
    "01-00-5E-01-01-01 => 01-00-5E-01-01-01",
    "Tx -> R1 -> R2 -> {Rx1, Rx2} (PATH) => Tx 得到 R1 得到 R2 得到 Rx1, Rx2 (PATH)",
    "Rx1 -> R2 (RESV_1) => Rx1 得到 R2 (RESV 下标 1 )",
    "Rx2 -> R2 (RESV_2) => Rx2 得到 R2 (RESV 下标 2 )",
    "Merge at R2: RESV_1 + RESV_2 -> RESV_merged => Merge at R2: RESV 下标 1 加 RESV 下标 2 得到 RESV merged",
    "R2 -> R1 -> Tx (RESV_merged) => R2 得到 R1 得到 Tx (RESV merged)"
  ]
}
```

**判定**：PASS。带 speech 公式 18/18 原样进入稿件且无 `\`；102 条例题公式（100 条唯一）`backslashResidue=0`、`commandResidue=0`（全量讲义唯一 `\` 是 `n-dns` 正文 Windows 路径 `C:\Windows\System32\drivers\etc\hosts`，非 LaTeX 命令）；10/10 已知 LaTeX 对照通过；16/16 期望用例（含 round 1 的 8 条与 round 2 的 4 条误读修复用例，以及范围连字符、十六进制、逗号保留 4 条）`actual === expected`、`inFixture=true`、`appearsInScript=true`，`expectedCaseFailures=0`。`suspicious` 仅命中 4 条合法 `\frac` 的“除以 数字”输出。

### AC3

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/workflow/qa-media02-r3/ac3.ts > .tmp/workflow/qa-media02-r3/ac3.log 2>&1; echo "AC3_EXIT=$?"; cat .tmp/workflow/qa-media02-r3/ac3.log
```

**真实输出（退出码 `AC3_EXIT=0`）**

```text
{
  "compared": 10,
  "rows": [
    {
      "nodeId": "n-internetwork",
      "scriptCharCount": 2830,
      "budgetChars": 2830,
      "independentSegmentChars": 2830,
      "independentTextChars": 2844,
      "estimatedAudioMs": 707500,
      "errBudgetVsCharCount": 0,
      "errBudgetVsText": 0.004922644163150493,
      "errBudgetVsSegments": 0
    },
    {
      "nodeId": "n-l2-switch",
      "scriptCharCount": 6606,
      "budgetChars": 6606,
      "independentSegmentChars": 6606,
      "independentTextChars": 6615,
      "estimatedAudioMs": 1651500,
      "errBudgetVsCharCount": 0,
      "errBudgetVsText": 0.0013605442176870747,
      "errBudgetVsSegments": 0
    },
    {
      "nodeId": "n-router",
      "scriptCharCount": 5044,
      "budgetChars": 5044,
      "independentSegmentChars": 5044,
      "independentTextChars": 5053,
      "estimatedAudioMs": 1261000,
      "errBudgetVsCharCount": 0,
      "errBudgetVsText": 0.0017811201266574313,
      "errBudgetVsSegments": 0
    },
    {
      "nodeId": "n-encapsulation",
      "scriptCharCount": 1272,
      "budgetChars": 1272,
      "independentSegmentChars": 1272,
      "independentTextChars": 1286,
      "estimatedAudioMs": 318000,
      "errBudgetVsCharCount": 0,
      "errBudgetVsText": 0.01088646967340591,
      "errBudgetVsSegments": 0
    },
    {
      "nodeId": "n-distance-vector",
      "scriptCharCount": 2041,
      "budgetChars": 2041,
      "independentSegmentChars": 2041,
      "independentTextChars": 2057,
      "estimatedAudioMs": 510250,
      "errBudgetVsCharCount": 0,
      "errBudgetVsText": 0.007778317938745746,
      "errBudgetVsSegments": 0
    },
    {
      "nodeId": "n-link-state",
      "scriptCharCount": 1523,
      "budgetChars": 1523,
      "independentSegmentChars": 1523,
      "independentTextChars": 1538,
      "estimatedAudioMs": 380750,
      "errBudgetVsCharCount": 0,
      "errBudgetVsText": 0.00975292587776333,
      "errBudgetVsSegments": 0
    },
    {
      "nodeId": "n-autonomous-system",
      "scriptCharCount": 1482,
      "budgetChars": 1482,
      "independentSegmentChars": 1482,
      "independentTextChars": 1494,
      "estimatedAudioMs": 370500,
      "errBudgetVsCharCount": 0,
      "errBudgetVsText": 0.008032128514056224,
      "errBudgetVsSegments": 0
    },
    {
      "nodeId": "n-tcpip-stack",
      "scriptCharCount": 7653,
      "budgetChars": 7653,
      "independentSegmentChars": 7653,
      "independentTextChars": 7662,
      "estimatedAudioMs": 1913250,
      "errBudgetVsCharCount": 0,
      "errBudgetVsText": 0.0011746280344557558,
      "errBudgetVsSegments": 0
    },
    {
      "nodeId": "n-ipv4-header",
      "scriptCharCount": 2367,
      "budgetChars": 2367,
      "independentSegmentChars": 2367,
      "independentTextChars": 2381,
      "estimatedAudioMs": 591750,
      "errBudgetVsCharCount": 0,
      "errBudgetVsText": 0.005879882402351953,
      "errBudgetVsSegments": 0
    },
    {
      "nodeId": "n-protocol-port",
      "scriptCharCount": 2664,
      "budgetChars": 2664,
      "independentSegmentChars": 2664,
      "independentTextChars": 2678,
      "estimatedAudioMs": 666000,
      "errBudgetVsCharCount": 0,
      "errBudgetVsText": 0.005227781926811053,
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
      "min": 0.0011746280344557558,
      "max": 0.01088646967340591,
      "mean": 0.005679644287508496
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

**判定**：PASS。10 份讲义 `budgetChars === scriptCharCount === independentSegmentChars`，`errBudgetVsCharCount` 与 `errBudgetVsSegments` min/max/mean 全 0；与含换行 `script.text` 的码点计数误差 min 0.0011746、max 0.0108865、mean 0.0056796（最大 1.0886% < 10%）；`allErrorsLt10Percent=true`。

### AC4

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/workflow/qa-media02-r3/ac4.ts > .tmp/workflow/qa-media02-r3/ac4.log 2>&1; echo "AC4_EXIT=$?"; cat .tmp/workflow/qa-media02-r3/ac4.log
```

**真实输出（退出码 `AC4_EXIT=0`）**

```text
{
  "compared": 10,
  "allEqual": true,
  "diffEmpty": true,
  "all50Equal": true,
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
      "firstSha256": "142114b0cfa284e15601c8f1aa369d34fa43fdc8ec95934121f46f3449db68ed",
      "secondSha256": "142114b0cfa284e15601c8f1aa369d34fa43fdc8ec95934121f46f3449db68ed",
      "equal": true,
      "firstDiffAt": -1
    },
    {
      "nodeId": "n-distance-vector",
      "bytes": 16161,
      "firstSha256": "d1be3c375ef8f4f41b6811d581a4e9a30d3a293ca302fa387b8e2584ae58d89b",
      "secondSha256": "d1be3c375ef8f4f41b6811d581a4e9a30d3a293ca302fa387b8e2584ae58d89b",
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

**判定**：PASS。10 份讲义两次生成 `allEqual=true`、`diffEmpty=true`，每份 `firstSha256 === secondSha256`、`firstDiffAt=-1`；附加全量 50 份 `all50Equal=true`。

### AC5

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/workflow/qa-media02-r3/ac5.ts > .tmp/workflow/qa-media02-r3/ac5.log 2>&1; echo "AC5_EXIT=$?"; cat .tmp/workflow/qa-media02-r3/ac5.log
```

**真实输出（退出码 `AC5_EXIT=0`）**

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
  "scriptUsesNonNoteBlockSpeech": true,
  "scriptAvoidsNoteBlockSpeech": true,
  "outlineSegmentCount": 3,
  "outlineSegments": [
    "链路状态。OSPF 使用链路状态数据库同步全网拓扑。四的平方",
    "备注证据正文段。这一段讲义正文明确写入，证据仅引用原页备注但必须朗读",
    "备注证据公式段。证据仅有备注时，公式仍应转为口语而不是被删掉。x 的平方 加 1"
  ],
  "workedSegments": [
    "读取原页公式块口语。四的平方",
    "备注块公式不应采用备注 speech。z 的四次方",
    "计算。16"
  ],
  "segmentCount": 11,
  "ssmlBreakCount": 10,
  "fullScriptText": "这一节我们讲 OSPF 链路状态。\n先说结论：OSPF 通过链路状态数据库实现全网拓扑同步。\n链路状态。OSPF 使用链路状态数据库同步全网拓扑。四的平方\n备注证据正文段。这一段讲义正文明确写入，证据仅引用原页备注但必须朗读\n备注证据公式段。证据仅有备注时，公式仍应转为口语而不是被删掉。x 的平方 加 1\n读取原页公式块口语。四的平方\n备注块公式不应采用备注 speech。z 的四次方\n计算。16\n不要把原页备注当作讲义正文。\n不要漏掉链路状态数据库。\n链路状态库同步，拓扑一致。"
}
```

**判定**：PASS。实际入口 `generateLecture`（`lectureStatus=verified`，`lectureSchemaValid=true`）→ `buildNarrationScript`：`lectureContainsNoteSentence=false`、`scriptContainsNoteSentence=false`、`scriptContainsNoteSpeech=false`；三段讲义正文（含仅引用备注证据的 `s2`、`s3`）与 `s3` 公式口语 `x 的平方 加 1` 均在稿中；`workedExample` 中无 speech 的 `4^2` 取到非备注公式块 `p7-f1` 的 `DocBlock.speech`（`四的平方`），`z^4` 取到非备注块 `p7-f2` 的 `z 的四次方` 而非备注块 speech（`scriptAvoidsNoteBlockSpeech=true`）；`outlineSegmentCount=3`、`segmentCount=11`、`ssmlBreakCount=10`（11 段间 10 个 400ms 停顿）。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify`（含 PG 集成门控） | PASS（退出码 0） | 命令与完整日志见 §七.1，日志文件 `.tmp/workflow/qa-media02-r3/verify.log` |
| `pnpm schema:check` | PASS（32/32 一致，退出码 0） | 见 §七.2，日志文件 `.tmp/workflow/qa-media02-r3/schema-check.log` |
| 本 feature 公开契约 | PASS | `packages/media/src/index.ts` 仅新增 MEDIA-02 导出（`SCRIPT_PAUSE_MS`/`buildNarrationScript`/`estimateTtsBudget`/`hasScriptMarkdown`/`latexToSpeech` 与 5 个类型导出）；`packages/schema`、`apps/api`、`packages/engine` 零差异；无 API 路由变更（见 §七.3） |
| 无密钥入库 | PASS | 改动/新增文件扫描 `NO_SECRET_MATCHES`；`git status` 无 `.env`/凭据文件（`NO_ENV_FILES`）（§七.3） |
| ADR-3 包边界 | PASS | `pnpm verify` 的 `check:boundaries` 扫描 88 文件 0 违规；`packages/media/src/script.ts` 仅 `import type` 自 `@examgraph/schema`，无 `node:*`/`require`（§七.1/§七.3） |
| 依赖/许可（MEDIA-02 范围） | PASS | `packages/media/package.json` 仅 workspace 依赖 `@examgraph/schema`，本 feature 未新增依赖（§七.3） |

### 七.1 `pnpm verify` 原文

**执行命令**

```bash
cd H:/ExamGraph && EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph' EXAMGRAPH_PG_TEST=1 pnpm verify > .tmp/workflow/qa-media02-r3/verify.log 2>&1; echo "VERIFY_EXIT=$?"
```

**真实输出（退出码 `VERIFY_EXIT=0`）**

```text
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
Scope: 9 of 10 workspace projects
packages/schema typecheck$ tsc --noEmit -p tsconfig.json
packages/schema typecheck: Done
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
packages/db typecheck$ tsc --noEmit -p tsconfig.json
packages/media typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
packages/media typecheck: Done
packages/engine typecheck: Done
packages/docparse typecheck: Done
packages/db typecheck: Done
packages/agent typecheck$ tsc --noEmit -p tsconfig.json
apps/web typecheck$ vue-tsc --noEmit -p tsconfig.json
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
packages/schema test:    Start at  21:35:44
packages/schema test:    Duration  321ms (import 60%, tests 26%, transform 11%, worker 3%)
packages/schema test: Done
packages/docparse test$ vitest run
packages/db test$ vitest run
packages/engine test$ vitest run
packages/media test$ vitest run
packages/db test:  RUN  v5.1.2 H:/ExamGraph/packages/db
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/packages/docparse
packages/media test:  RUN  v5.1.2 H:/ExamGraph/packages/media
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/packages/engine
packages/media test:  Test Files  5 passed (5)
packages/media test:       Tests  44 passed (44)
packages/media test:    Start at  21:35:45
packages/media test:    Duration  940ms (import 71%, tests 15%, transform 7%, worker 7%)
packages/media test: Done
packages/db test:  Test Files  1 passed | 1 skipped (2)
packages/db test:       Tests  38 passed | 6 skipped (44)
packages/db test:    Start at  21:35:45
packages/db test:    Duration  1.15s (import 95%, transform 2%, worker 2%, tests 1%)
packages/db test: Done
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/docparse test:    Start at  21:35:45
packages/docparse test:    Duration  1.28s (tests 47%, import 43%, transform 5%, worker 4%)
packages/docparse test: Done
packages/engine test:  Test Files  14 passed (14)
packages/engine test:       Tests  207 passed (207)
packages/engine test:    Start at  21:35:45
packages/engine test:    Duration  39.78s (tests 96%, import 3%, transform 1%)
packages/engine test: Done
apps/web test$ vitest run
packages/agent test$ vitest run
packages/eval test$ vitest run
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/packages/eval
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/packages/agent
apps/web test:  RUN  v5.1.2 H:/ExamGraph/apps/web
apps/web test:  Test Files  21 passed (21)
apps/web test:       Tests  117 passed (117)
apps/web test:    Start at  21:36:25
apps/web test:    Duration  3.27s (environment 87%, import 7%, tests 5%, transform 1%)
apps/web test: Done
packages/agent test:  Test Files  16 passed (16)
packages/agent test:       Tests  129 passed (129)
packages/agent test:    Start at  21:36:25
packages/agent test:    Duration  3.79s (import 57%, tests 36%, transform 6%, worker 2%)
packages/agent test: Done
packages/eval test:  Test Files  6 passed (6)
packages/eval test:       Tests  32 passed (32)
packages/eval test:    Start at  21:36:25
packages/eval test:    Duration  4.43s (tests 76%, import 18%, transform 4%, worker 1%)
packages/eval test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/apps/api
apps/api test: {"level":30,"time":1797860191828,"pid":87784,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1797860191832,"pid":87784,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":2.598500000000058,"msg":"request completed"}
apps/api test:  Test Files  18 passed (18)
apps/api test:       Tests  99 passed (99)
apps/api test:    Start at  21:36:30
apps/api test:    Duration  8.54s (tests 70%, import 27%, transform 2%, worker 1%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph


 Test Files  14 passed (14)
      Tests  115 passed (115)
   Start at  21:36:39
   Duration  7.28s (tests 91%, import 7%, transform 1%)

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
.tmp/strict-ikDrlJ/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-ikDrlJ/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-ikDrlJ/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-ikDrlJ/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
VERIFY_EXIT=0
```

### 七.2 `pnpm schema:check` 原文

**执行命令**

```bash
cd H:/ExamGraph && pnpm schema:check > .tmp/workflow/qa-media02-r3/schema-check.log 2>&1; echo "SCHEMA_CHECK_EXIT=$?"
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
cd H:/ExamGraph && {
echo '$ git rev-parse HEAD'; git rev-parse HEAD;
echo '$ git status --porcelain -- packages/schema apps/api packages/engine'; git status --porcelain -- packages/schema apps/api packages/engine;
echo '$ git diff --stat -- packages/schema apps/api packages/engine'; git diff --stat -- packages/schema apps/api packages/engine;
echo '$ media index exports'; grep -n "export" packages/media/src/index.ts | head -25;
echo '$ media package deps'; cat packages/media/package.json;
echo '$ node imports in script.ts'; grep -n "from 'node:\|require(" packages/media/src/script.ts || echo 'NO_NODE_IMPORTS';
echo '$ external imports in script.ts'; grep -n "^import" packages/media/src/script.ts;
} > .tmp/workflow/qa-media02-r3/contract-audit.log 2>&1; cat .tmp/workflow/qa-media02-r3/contract-audit.log
grep -rInE "(sk-[A-Za-z0-9]{16,}|API_KEY\s*[:=]\s*['\"][^'\"]+|BEGIN (RSA|EC|OPENSSH) PRIVATE KEY)" packages/media/src/script.ts packages/media/src/script.test.ts || echo 'NO_SECRET_MATCHES'
git status --porcelain | grep -E '\.env|credentials' || echo 'NO_ENV_FILES'
```

**真实输出**

```text
$ git rev-parse HEAD
824d2051866266076f1174f8436ae64572eaa855
$ git status --porcelain -- packages/schema apps/api packages/engine
$ git diff --stat -- packages/schema apps/api packages/engine
$ media index exports
7:export const MEDIA_PACKAGE = '@examgraph/media' as const;
10:export {
17:export type {
25:export {
31:export type {
40:export {
52:export type {
63:export {
73:export type { VolcengineTTSConfig } from './tts/volcengine.js';
$ media package deps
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
$ node imports in script.ts
NO_NODE_IMPORTS
$ external imports in script.ts
8:import type { DocBlock, DocPage, Evidence, Lecture } from '@examgraph/schema';
NO_SECRET_MATCHES
NO_ENV_FILES
```

## 八、规格疑问（可选）

本轮未发现新的规格疑问。历史 round 2 §八 关于 `formula` 字段真实字符集（纯文本/ASCII 标识符公式）的观察仍建议负责人后续明确；本轮 50 份金标讲义 102 条例题公式全部按现行规则正确朗读，不影响本轮判定。

## 九、结论摘要（不超过 5 行）

MEDIA-02 round 3 总判定 PASS：AC1–AC5 全部通过。20 份讲义 Markdown 违例 0；带 speech 公式 18/18 与 102 条例题公式（含 round 1/2 的 12 条回归用例）均朗读正确且无命令残留；AC3 误差 max 1.0886% < 10%；AC4 两次生成 diff 为空；AC5 实际入口产稿隔离原页备注且保留备注证据段。批次附加检查全过（`pnpm verify` 退出 0、`pnpm schema:check` 32/32、边界 88 文件 0 违规、无密钥、公开契约无破坏性变更）。下一步：归档本报告并更新 INDEX/feature_list 状态；MEDIA-03 可基于本模块口播稿继续。
