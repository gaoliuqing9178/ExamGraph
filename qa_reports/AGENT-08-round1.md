# 验收报告 · AGENT-08

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | AGENT-08 |
| feature_title | S8 生成与校验讲义；同一内容生成批次承接 §5.11 的 S9 客观题生成与校验。 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-21 / T8** |
| 报告生成时间 | 2026-12-21 20:11 |
| 代码基线 | dev 分支 `git rev-parse HEAD` = `b7025d4f10e139514785e47a0ba3088ca851d038` + 工作区 25 项候选变更（7 个修改、1 个删除、17 个未跟踪；逐文件 SHA-256 与 `.tmp/workflow/baseline-web06-agent08.sha256` 一致：24 文件 0 不匹配、`apps/web/src/views/PlanView.vue` 已删除，整表 SHA-256 `958df48ab37ab8e0a6c5fc8cd37b7c10940e995732b846cbf7af85f4eff30c00`）。验收方只写 `.tmp/qa-web06-agent08/` 下临时脚本/日志与本报告，未修改任何候选源码、测试断言或规格。 |
| 验收方 | QA-WEB06-AGENT08-R1（独立验收子代理，全新上下文，未参与实现） |
| 判定 | **FAIL** |

## 二、验收结果

**总判定：`FAIL`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | `pnpm agent08:gold` 真实模型实跑主金标 50 节点：`meanSourceCoverage = 0.8153333333333335 ≥ 0.75`，分布 `lt0.6=9 / 0.6–0.75=3 / 0.75–0.9=12 / ≥0.9=26`，`min=0.25, max=1`，50/50 `verified/degraded` 通过 schema；独立重算与 `Lecture.sourceCoverage` 50/50 一致（§六 AC1）。 |
| AC2 | PASS | 50 份讲义共 244 段，逐段回查解析后的 PPTX 源块，缺失合法 evidence 段数 `0`；8 个计算/推导型正常讲义的 `workedExample` 均存在且证据合法；注入幽灵证据后被过滤并回填真实源块，缺失仍为 `0`（§六 AC2）。 |
| AC3 | PASS | Markdown 标题/列表/强调/代码/引用/链接/删除线均被清理，数学 `x^2 + y^2 ≤ r^2`、`α`、`∑`、`a*b`、`x_1`、`O(n)`、`distance-vector` 与普通标点保留；经 `generateLecture` 清洗后 `body` 无 Markdown 结构；主金标 244 段 `markdownSections=0`（§六 AC3）。 |
| AC4 | PASS | 注入模型不可用、调用中 `TOKEN_BUDGET_EXCEEDED`、预置 `budgetExhausted`（0 次调用）三种失败，均产出 `status='degraded'`、`outline` 4 段非空、每段证据可回查真实源块、`LectureSchema` 与 JSON 往返合法；短源页按 D10 保守口径补足 3 段并逐段引用真实块（§六 AC4）。 |
| AC5 | PASS | 2 个未达标段触发定向重写时，重写请求仅列未达标 `id=s2/s3`，达标段 `s1` 前后 JSON 完全一致（`anchorSectionDiff=""`）；重写后 `verified`/`sourceCoverage=1`；一次重写仍不达标时 `degraded` 且总调用数保持 2（§六 AC5）。 |
| AC6 | FAIL | 人工题、模板题、AI 盲验一致、AI 盲验不一致四例、verify 输入无答案/解析、批量每节点 1 题、L0 缺题降级、usage 三态与默认容差均通过；但普通上传课程文本含日期/分数时被裸正则误判为 IPv4 前缀并生成非来源语义的 `template_generated` 题（§六 AC6；§三 AC6 失败）。 |

> 总判定规则（不可协商）：全部 AC 为 PASS 且附加检查全过 → `PASS`；任一 AC 为 FAIL → `FAIL`；因环境/依赖/外部服务不可用而无法执行 → `BLOCKED`。本轮 AC1–AC5 与批次附加检查全 PASS，AC6 为 FAIL，故总判定 `FAIL`。

## 三、通过 / 失败原因

### AC1–AC5 通过

- **AC1**：独立实跑 `pnpm agent08:gold`（模型 `qwen3.8-flash`，退出码 0，耗时 447605.1 ms，用量 `prompt+completion=851866`、无 blocked/warning）产出 50 份讲义。报告 `ac1.meanSourceCoverage=0.8153333333333335`、分布 `lt_0_6=9, from_0_6_to_0_75=3, from_0_75_to_0_9=12, ge_0_9=26`、`min=0.25, max=1`；独立脚本按 §3.4 重算 50/50 一致（`reportedMismatch=0`），满足 ≥0.75。开发方此前一轮实跑为 0.8393333333333335，真实模型有随机性但两轮均过阈值，阈值余量约 0.065。
- **AC2**：50 份讲义 244 段，`missingEvidenceSections=0`、`schemaInvalid=0`；8 个 `calculation/derivation` 且非 degraded 的讲义均带 `workedExample`（步数 4–6），证据合法计数均 ≥1（`calcDerivationMissingWorkedExample=0`、`calcDerivationBadEvidence=0`）。幽灵证据用例中模型给出 `page=9/ghost-block` 被过滤，`s1` 回填 `b1,b2`、`s2` 过滤幽灵保留 `b2`，缺失仍为 0 且含回填告警。
- **AC3**：独立样例清洗后为「子网划分要点 CIDR 表示无类别域间路由，subnet mask 有 32 位 使用 subnet mask 计算网络地址 注意：x^2 + y^2 ≤ r^2，α 与 ∑ 保持原样 a*b 与 x_1 和 distance-vector 以及 O(n) 详见 CIDR 文档 与 旧说法」，无 `#`/`**`/反引号/引用/链接/删除线；4 条纯数学/术语普通正文 `unchanged=true`；经 `generateLecture` 清洗的 3 段 body/title 均 `hasMd=false` 且保留 `OSPF`/`LSA`/`Dijkstra`/`cost = 10^8 / bandwidth`/`α ≤ β`/`O(n)`/`a*b`/`area border router`/`backbone area`；主金标 244 段 `markdownSections=0`。
- **AC4**：模型不可用（`LLM_UPSTREAM_ERROR`）、调用中抛 `TOKEN_BUDGET_EXCEEDED`、预置 `budgetExhausted`（外部客户端 `preCalls=0`、`llmCalls=0`）三种场景均 `status='degraded'`、`outline` 4 段、每段 `sectionEvidenceLegalCounts=[1,1,1,1]`，`sectionResolved` 逐段回查真实块文本（`b1/b2/b3/b4`）；`pitfalls=2`、`selfCheck=3`、`LectureSchema` 与 JSON 往返合法、学习页所需字段（`tldr/nodeId/contentHash/sourceCoverage/status`）齐备。短源页单块单句「OSPF uses LSAs.」按 D10 拆为 3 段（`OSPF`、`uses`、`LSAs.`）每段证据指向 `page=1 block=only` 且可回查原句；多句短页拆为 3 句，均合法。
- **AC5**：首轮 3 段中 `s1` 含 3 个命中术语（有依据），`s2/s3` 无术语（未依据），`sourceCoverage=1/3` 触发重写；重写请求 tier `reasoning`、stepKey `S8:n-ospf:rewrite`，用户消息含 `id=s2`/`id=s3` 且不含 `id=s1`；即使重写返回额外 `id=s1` 篡改也被忽略，`anchorSectionBefore` 与 `anchorSectionAfter` 完全相同、`anchorSectionDiff=""`；重写后 `s2,s3` 被替换、`rewrittenSectionIds=["s2","s3"]`、`sourceCoverage=1`、`status=verified`。重写仍不达标场景 `requests=2`、`status=degraded`、`sourceCoverage=0.3333333333333333`，未发起第三次调用。

### AC6 失败

- **期望**：`feature_list.json` AGENT-08 AC6 要求「普通上传课程也能获得有来源、通过准入的练习题」，check 要求覆盖人工题、模板题、AI 盲验一致及不一致四例、verify 输入无答案与解析、每主线节点题量、L0 缺题降级；evidence 要求各题 `trustTier`/`usage`/合法证据、不一致题未入库、正常模式每主线节点 ≥1 道客观题、开放自检单列。原页文本 `The exam is on 2026/12/21 and the score weight is 1/2.` 不含 IPv4/CIDR/前缀语义，节点 `u-date` 为 `ordinary upload course` 的 `concept` 节点；该节点不应产出 IPv4 前缀模板题，应走 AI 双通道或 L0 开放自检。
- **实际**：`generateQuizForNode` 对 `u-date`（`nodeType='concept'`，第 8 页唯一块文本为上述日期/分数句）在未调用模型（`llmCalls=0`、`stubCalls=0`）、无任何告警、`degraded=false` 的情况下，返回且仅返回一条 `trustTier='template_generated'`、`usage='diagnostic'`、`qtype='numeric_fill'` 题：`id='q-upload-course-u-date-template-cidr-1'`，`stem='一个 IPv4 前缀 /12 包含多少个可用主机地址？'`，`answerKey='1048574'`，`numericTolerance=10485.74`，`explanation='IPv4 地址共 32 位，主机位为 20 位，可用主机数 2^20 - 2 = 1048574。'`，证据 `{"docId":"u1","page":8,"blocks":["p8"]}`（该块只写了日期 `2026/12/21` 与权重 `1/2`）。题目把日期中的 `/12`（或分数 `1/2` 的 `/2`）当成 IPv4 CIDR 前缀，题面与答案均不是原页语义的来源；由于模板在 AI 通道之前短路，该节点也不会触发 AI 盲验或 L0 开放自检。四例枚举检查本身均通过：人工题 `human_verified`/`diagnostic` 且 0 模型调用；模板 `/26` 题 `template_generated`/`inline`、`answerKey=62`、`tol=0.62`、0 模型调用；AI 一致题 `ai_dual_verified`/`inline`、`explanation` 含 sentinel、verify 输入与 system 均不含 `answerKey`/`explanation`/sentinel 且含题干/选项/源块；AI 不一致题未入库（`itemCount=0`、`aiRejectedCount=1`、`aiVerifiedCount=0`、`warnings` 含「盲验答案不一致（通道 A=B，通道 B=A）」）、L0 `openSelfChecks` 2 条均 `scoring='unscored'`；批量 3 节点各 1 题、`openSelfChecks=[]`、证据 3/3 合法；L0 无客户端/超预算（调用抛错 1 次）/预置预算 0 调用均降级开放自检；usage 三态与 `defaultNumericTolerance` 边界（0→0.01、-200→2、1.5→0.015）均正确。
- **定位**：`packages/agent/src/stages/s9-quiz.ts:347`（`findTemplateMatch` 仅对块文本做正则）；`:365`（`const cidr = findTemplateMatch(material, /\/(\d{1,2})\b/u);` 无 IPv4/CIDR 上下文要求、无日期/分数排除）；`:356–396`（`generateTemplateItems` 对任意节点调用）；`:514–528`（`generateQuizForNode` 在 `items.length < target` 且任意 `nodeType` 下均先于 AI 通道调用模板，匹配成功即跳过 AI 与 L0）。`scripts/agent08-gold.ts --s9-only` 的真实样本同样显示模板对所有节点类型生效：`n-distance-vector`（`derivation`）输出「一个 IPv4 前缀 /12 包含多少个可用主机地址？」（证据为该页 note 中的 `172.16.0.0/12 (RFC 1918)`），`n-encapsulation`（`concept`）输出 `/24` 模板题；详见 §六 AC6 附加输出 `.tmp/qa-web06-agent08/inspect-gold-s9.log`。
- **影响范围**：所有上传课程中只要原页出现形如 `YYYY/MM/DD` 的日期、`1/2`/`3/4` 分数、比值、编号 `2026/12` 等文本，`S9` 就可能产出与节点内容无关的 IPv4 前缀题并标记为 `template_generated`（用户可见且显示为可信模板题）；模板短路使该节点无法得到 AI 双通道校验题或开放自检，直接影响 AC6「普通上传课程也能获得有来源、通过准入的练习题」及普通课程主线题质量。不涉及答案泄露、崩溃或数据损坏。
- **严重级别**：P1（普通上传课程会生成与来源语义不符的题目，阻断 AC6 与 AGENT-08 总判定；非崩溃级）。

## 四、复现步骤

> 环境：Windows 11 + Git Bash；Node v22.20.0；pnpm 11.1.3；Docker Desktop 已启动，`examgraph-postgres` 暴露 `localhost:15432`；`DASHSCOPE_API_KEY` 已在环境中设置（真实模型实跑用，脚本/日志不打印密钥）。所有命令工作目录 `H:/ExamGraph`，逐字可执行；验收脚本与日志均在 `.tmp/qa-web06-agent08/`，不修改候选源码/测试/规格。

```bash
cd H:/ExamGraph
pnpm install

# 0) 共同基线全量检查（PG 集成门控）与 schema 一致性（完整原文归档于 qa_reports/WEB-06-round1.md §七）
EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph' EXAMGRAPH_PG_TEST=1 pnpm verify > .tmp/qa-web06-agent08/verify.log 2>&1; echo "VERIFY_EXIT=$?"
pnpm schema:check > .tmp/qa-web06-agent08/schema-check.log 2>&1; echo "SCHEMA_CHECK_EXIT=$?"

# 1) AC1：主金标真实模型实跑（约 7.5 分钟，产出 .tmp/workflow/agent08/lectures.json 与 gold-report.json）并独立重算覆盖率
pnpm agent08:gold > .tmp/qa-web06-agent08/agent08-gold.log 2>&1; echo "GOLD_EXIT=$?"
mkdir -p .tmp/qa-web06-agent08/gold-run
cp .tmp/workflow/agent08/lectures.json .tmp/workflow/agent08/gold-report.json .tmp/qa-web06-agent08/gold-run/
pnpm exec tsx .tmp/qa-web06-agent08/a08-ac1-report.ts > .tmp/qa-web06-agent08/a08-ac1.log 2>&1; echo "AC1_EXIT=$?"

# 2) AC2：逐段合法证据回查 + 幽灵证据过滤回填
pnpm exec tsx .tmp/qa-web06-agent08/a08-ac2.ts > .tmp/qa-web06-agent08/a08-ac2.log 2>&1; echo "AC2_EXIT=$?"

# 3) AC3：Markdown 清洗与数学/术语保留测试
pnpm exec tsx .tmp/qa-web06-agent08/a08-ac3.ts > .tmp/qa-web06-agent08/a08-ac3.log 2>&1; echo "AC3_EXIT=$?"

# 4) AC4：模型不可用 / 超预算（抛错与 budgetExhausted）/ 短源页降级
pnpm exec tsx .tmp/qa-web06-agent08/a08-ac4.ts > .tmp/qa-web06-agent08/a08-ac4.log 2>&1; echo "AC4_EXIT=$?"

# 5) AC5：定向重写只改不达标段
pnpm exec tsx .tmp/qa-web06-agent08/a08-ac5.ts > .tmp/qa-web06-agent08/a08-ac5.log 2>&1; echo "AC5_EXIT=$?"

# 6) AC6：人工/模板/AI 一致/AI 不一致/verify 不泄露/批量每节点/L0/usage/容差 + 日期分数模板误触发探针
pnpm exec tsx .tmp/qa-web06-agent08/a08-ac6.ts > .tmp/qa-web06-agent08/a08-ac6.log 2>&1; echo "AC6_EXIT=$?"

# 7) AC6 附加真实模型样本与证据块回查
pnpm agent08:gold --s9-only > .tmp/qa-web06-agent08/agent08-s9-real.log 2>&1; echo "S9_REAL_EXIT=$?"
cp .tmp/workflow/agent08/s9-report.json .tmp/qa-web06-agent08/gold-run/s9-report.json
pnpm exec tsx .tmp/qa-web06-agent08/inspect-gold-s9.ts > .tmp/qa-web06-agent08/inspect-gold-s9.log 2>&1; echo "INSPECT_EXIT=$?"

# 8) 候选自带 AGENT-08 单测（补充）
pnpm --filter @examgraph/agent exec vitest run src/stages/s8-lecture.test.ts src/stages/s9-quiz.test.ts src/coverage.test.ts > .tmp/qa-web06-agent08/agent08-unit.log 2>&1; echo "UNIT_EXIT=$?"
```

**复现稳定性**：AC2–AC6 的桩测与探针每次必现（确定性输入/桩响应）；AC6 失败探针固定文本 `The exam is on 2026/12/21 and the score weight is 1/2.` 每次产出 `/12` 模板题（脚本退出码 1、`templateFalsePositiveFree=false`）。AC1 真实模型实跑有随机性：开发方 2026-12-21 前一轮 `meanSourceCoverage=0.8393333333333335`，验收方本轮 `0.8153333333333335`，两轮均 ≥0.75；真实模型输出/覆盖率会随运行波动。AC4/AC5/AC6 桩测与真实模型独立。本轮实跑均成功（AC1–AC5 脚本退出 0；AC6 脚本按失败判定退出 1；`agent08:gold` 退出 0；`--s9-only` 退出 0）。

**最小复现数据**：
- AC1/AC2/AC3 金标：`data/presets/tcpip-routing-2026/graph.json`（50 节点）+ `data/presets/tcpip-routing-2026/source/TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx`。
- AC2–AC6 最小源页/节点内联于 `.tmp/qa-web06-agent08/a08-ac2.ts`–`a08-ac6.ts`；AC6 失败输入为第 8 页块 `p8.text = "The exam is on 2026/12/21 and the score weight is 1/2."`，节点 `id=u-date`、`nodeType=concept`、`pageSpan={docId:'u1',from:8,to:8}`、`usage=diagnostic`。

## 五、解决方案

**修复方案 A（推荐：S9 模板匹配加语境守卫与节点类型限定，不改 schema）**
- 改动文件：`packages/agent/src/stages/s9-quiz.ts`；回归测试：`packages/agent/src/stages/s9-quiz.test.ts`。
- 改动内容：
  1. 将 `generateTemplateItems` 中的 CIDR 匹配从裸 `/\/(\d{1,2})\b/u`（`:365`）改为语境受限匹配，至少满足以下之一并捕获前缀数字为 group 1：
     - 点分四段 IPv4 地址后跟前缀：`/\b(?:\d{1,3}\.){3}\d{1,3}\/(\d{1,2})\b/u`（匹配金标 `172.16.20.10/24`、`172.16.0.0/12`）；
     - 明确前缀关键词邻近：`/(?:IPv4|CIDR|prefix|subnet|子网|前缀|掩码)[^\n]{0,24}\/(\d{1,2})\b/iu`（匹配测试夹具 `IPv4 prefix /26`）。
     两种模式均不应命中 `2026/12/21`、`1/2`、`3/4` 等日期/分数（若关键词后紧跟年份日期需显式排除 `\d{4}\/\d{1,2}`）；保留 `prefix >= 1 && prefix <= 30` 校验。
  2. 在 `generateQuizForNode` 调用 `generateTemplateItems`（`:514`）前加节点类型/语境守卫：仅 `node.nodeType === 'calculation'`（或至少 `calculation|derivation` 且命中上述语境模式）走 CIDR/进制模板，避免 `concept`/排期节点因日期/分数文本被模板短路，确保未命中时继续进入 AI 双通道或 L0 开放自检。
  3. 关键代码示意：
     ```ts
     const cidrPatterns = [
       /\b(?:\d{1,3}\.){3}\d{1,3}\/(\d{1,2})\b/u,
       /(?:IPv4|CIDR|prefix|subnet|子网|前缀|掩码)[^\n]{0,24}\/(\d{1,2})\b/iu,
     ];
     let cidr: TemplateMatch | null = null;
     for (const pattern of cidrPatterns) {
       cidr = findTemplateMatch(material, pattern);
       if (cidr !== null) break;
     }
     ```
  4. 在 `s9-quiz.test.ts` 增加守卫用例：普通概念节点文本含 `2026/12/21` 与 `1/2` 时 `generateTemplateItems` 不产出 `template_generated` 题目（结果应走 AI 或 L0 openSelfChecks），并把 `The exam is on 2026/12/21 and the score weight is 1/2.` 作为最小回归样本；保留 `/26`、二进制 `1011` 与点分四段 `/12` 正例。
- 预计工作量：1–2 小时。
- 回归风险：原页只写「prefix /26」而既无点分地址也无 `IPv4/CIDR/prefix` 词的块将不再走模板、回退 AI 双通道或 L0 开放自检（符合规格兜底，但可能改变部分节点 `trustTier`）；需确认金标与夹具中依赖模板的文本（`IPv4 prefix /26`、`172.16.20.10/24`、`172.16.0.0/12`、`Binary 1011`）仍命中。
- **验收复跑清单**（修复后重新执行）
  - AGENT-08 AC6 全部（四例、verify 不泄露、批量每节点题量、L0、usage 三态、数值容差、模板误触发探针）
  - AGENT-08 AC1–AC5 回归（重点 AC2/AC3/AC4/AC5 涉及的 `s8-lecture`/`coverage` 未改时可跑单测与金标 `--s9-only`）
  - 全量 `EXAMGRAPH_TEST_DATABASE_URL=postgresql://examgraph:examgraph_dev@localhost:15432/examgraph EXAMGRAPH_PG_TEST=1 pnpm verify`、`pnpm schema:check`

**修复方案 B（备选：仅在命中 CIDR 模板时要求块内同时出现 IPv4 语义关键词）**
- 改动文件同为 `s9-quiz.ts`；将 `findTemplateMatch` 的 CIDR 检测改为对块文本同时要求 `IPv4|CIDR|prefix|子网|前缀|掩码` 且排除 `\b\d{4}\/\d{1,2}\b` 日期模式；风险是若课件只写 `172.16.0.0/12` 无关键词会漏模板，因此推荐方案 A 的双模式。

## 六、证据附录

### AC1

**执行命令**

```bash
cd H:/ExamGraph && pnpm agent08:gold
```

**真实输出**

```text
$ tsx scripts/agent08-gold.ts
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=9119 outChars=3783
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10040 outChars=4394
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=11388 outChars=4748
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10877 outChars=2078
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=13581 outChars=3336
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=12083 outChars=2380
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=11647 outChars=2236
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10752 outChars=2028
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=11655 outChars=2289
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=4433 outChars=1290
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=4209 outChars=1262
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=4281 outChars=1290
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10189 outChars=4253
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=4992 outChars=1405
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=4274 outChars=1290
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=13819 outChars=2605
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=12879 outChars=3181
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=7410 outChars=2876
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=21871 outChars=4786
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=12011 outChars=2134
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=8428 outChars=1680
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10299 outChars=4470
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10881 outChars=3937
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=15647 outChars=3463
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=12366 outChars=5428
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=2305 outChars=677
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=14119 outChars=5295
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10325 outChars=2276
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=12401 outChars=5245
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=8582 outChars=1909
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=13970 outChars=5330
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=12737 outChars=5186
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10582 outChars=2139
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=12550 outChars=2127
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=4389 outChars=991
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=14773 outChars=3522
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10974 outChars=4426
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=29990 outChars=7507
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=16513 outChars=3307
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=3707 outChars=857
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=14056 outChars=5570
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=15914 outChars=2976
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=14522 outChars=3944
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10193 outChars=2621
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=13799 outChars=5893
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=9239 outChars=3927
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=9349 outChars=2155
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=12128 outChars=2987
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=11717 outChars=2622
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=8608 outChars=1956
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=8551 outChars=1349
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=7574 outChars=3007
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=15086 outChars=5612
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=11144 outChars=2042
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=11252 outChars=3993
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=11152 outChars=4399
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=14006 outChars=2554
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10358 outChars=4349
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=2633 outChars=609
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10739 outChars=2547
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=14146 outChars=5891
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=11442 outChars=2207
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=17749 outChars=3661
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=9549 outChars=3801
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10469 outChars=2759
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=14955 outChars=3651
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=11044 outChars=4559
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=13040 outChars=5155
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=13485 outChars=5222
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=14597 outChars=3524
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=11940 outChars=2213
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=11510 outChars=5184
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10820 outChars=2399
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=11805 outChars=5064
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=7739 outChars=1732
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=13300 outChars=5488
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=12081 outChars=5255
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=12997 outChars=5558
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=8528 outChars=2457
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=7797 outChars=3299
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=13507 outChars=5001
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=8615 outChars=2118
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=8848 outChars=3775
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=11262 outChars=2625
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=8665 outChars=3235
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=12071 outChars=2535
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=14003 outChars=6347
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10368 outChars=4322
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10974 outChars=2496
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=11990 outChars=2857
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10348 outChars=3935
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=13079 outChars=2980
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=14413 outChars=3257
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10803 outChars=4597
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10095 outChars=4210
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=8961 outChars=1950
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=13349 outChars=5205
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=8647 outChars=1662
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=12083 outChars=2353
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=11773 outChars=4533
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=11434 outChars=2178
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=13054 outChars=5900
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=12076 outChars=2370
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=11396 outChars=2797
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=12777 outChars=4708
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=11712 outChars=2297
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10864 outChars=2233
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=15029 outChars=5844
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=12830 outChars=2936
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=16912 outChars=6536
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=15302 outChars=3027
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=17107 outChars=6589
{
  "ac1": {
    "threshold": 0.75,
    "meanSourceCoverage": 0.8153333333333335,
    "distribution": {
      "lt_0_6": 9,
      "from_0_6_to_0_75": 3,
      "from_0_75_to_0_9": 12,
      "ge_0_9": 26
    },
    "min": 0.25,
    "max": 1,
    "passes": true
  },
  "ac2": {
    "missingEvidenceCount": 0,
    "passes": true
  },
  "ac3": {
    "markdownSectionCount": 0,
    "passes": true
  },
  "ac4Ac5": {
    "statusCounts": {
      "verified": 38,
      "degraded": 12,
      "draft": 0
    },
    "usedRewriteCount": 2,
    "rewrittenSectionCount": 5,
    "evidenceFilledCount": 0,
    "calcDerivationWorkedExampleRequired": 8,
    "workedExampleFailures": []
  },
  "schemaFailures": [],
  "batchStats": {
    "nodeCount": 50,
    "verified": 38,
    "degraded": 12,
    "llmCalls": 54,
    "meanSourceCoverage": 0.8153333333333335
  },
  "usage": {
    "course": 851866,
    "job": 851866,
    "step": 0,
    "warning": false,
    "blocked": false
  },
  "elapsedMs": 447605.1,
  "reportPath": "H:\\ExamGraph\\.tmp\\workflow\\agent08\\gold-report.json",
  "lecturesPath": "H:\\ExamGraph\\.tmp\\workflow\\agent08\\lectures.json"
}
```

（命令退出码：`.tmp/qa-web06-agent08/agent08-gold.exit` = `EXIT=0`；产物 `.tmp/qa-web06-agent08/gold-run/gold-report.json`、`lectures.json`。）

**执行命令（独立重算 `sourceCoverage` 与报告值比对）**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/qa-web06-agent08/a08-ac1-report.ts
```

**真实输出**

```text
{"check":"a08_ac1_gold_course_source_coverage_mean_ge_0_75","pass":true,"lectureCount":50,"schemaInvalid":0,"reportedMismatch":0,"meanSourceCoverage":0.8153333333333335,"distribution":{"lt_0_6":9,"from_0_6_to_0_75":3,"from_0_75_to_0_9":12,"ge_0_9":26},"quantiles":{"min":0.25,"p25":0.75,"median":1,"p75":1,"max":1},"statusCounts":{"verified":38,"degraded":12,"draft":0},"perNode":[{"nodeId":"n-internetwork","reported":0.25,"recomputed":0.25,"anchored":1,"total":4,"unanchored":[{"id":"s1","terms":[],"hitTerms":[],"ratio":0},{"id":"s2","terms":[],"hitTerms":[],"ratio":0},{"id":"s4","terms":[],"hitTerms":[],"ratio":0}]},{"nodeId":"n-l2-switch","reported":0.4,"recomputed":0.4,"anchored":2,"total":5,"unanchored":[{"id":"s1","terms":[],"hitTerms":[],"ratio":0},{"id":"s2","terms":[],"hitTerms":[],"ratio":0},{"id":"s5","terms":[],"hitTerms":[],"ratio":0}]},{"nodeId":"n-router","reported":0.6,"recomputed":0.6,"anchored":3,"total":5,"unanchored":[{"id":"s1","terms":[],"hitTerms":[],"ratio":0},{"id":"s2","terms":[],"hitTerms":[],"ratio":0}]},{"nodeId":"n-encapsulation","reported":1,"recomputed":1,"anchored":4,"total":4,"unanchored":[]},{"nodeId":"n-distance-vector","reported":0.6,"recomputed":0.6,"anchored":3,"total":5,"unanchored":[{"id":"s1","terms":[],"hitTerms":[],"ratio":0},{"id":"s4","terms":[],"hitTerms":[],"ratio":0}]},{"nodeId":"n-link-state","reported":0.3333333333333333,"recomputed":0.3333333333333333,"anchored":2,"total":6,"unanchored":[{"id":"s1","terms":[],"hitTerms":[],"ratio":0},{"id":"s2","terms":[],"hitTerms":[],"ratio":0},{"id":"s4","terms":[],"hitTerms":[],"ratio":0},{"id":"s5","terms":[],"hitTerms":[],"ratio":0}]},{"nodeId":"n-autonomous-system","reported":1,"recomputed":1,"anchored":4,"total":4,"unanchored":[]},{"nodeId":"n-tcpip-stack","reported":0.8333333333333334,"recomputed":0.8333333333333334,"anchored":5,"total":6,"unanchored":[{"id":"s3","terms":[],"hitTerms":[],"ratio":0}]},{"nodeId":"n-ipv4-header","reported":1,"recomputed":1,"anchored":5,"total":5,"unanchored":[]},{"nodeId":"n-protocol-port","reported":0.8,"recomputed":0.8,"anchored":4,"total":5,"unanchored":[{"id":"s5","terms":[],"hitTerms":[],"ratio":0}]},{"nodeId":"n-demux","reported":0.75,"recomputed":0.75,"anchored":3,"total":4,"unanchored":[{"id":"s3","terms":[],"hitTerms":[],"ratio":0}]},{"nodeId":"n-ipv4-address","reported":0.5,"recomputed":0.5,"anchored":2,"total":4,"unanchored":[{"id":"s1","terms":[],"hitTerms":[],"ratio":0},{"id":"s4","terms":[],"hitTerms":[],"ratio":0}]},{"nodeId":"n-subnet-mask","reported":1,"recomputed":1,"anchored":5,"total":5,"unanchored":[]},{"nodeId":"n-vlsm","reported":0.8,"recomputed":0.8,"anchored":4,"total":5,"unanchored":[{"id":"s3","terms":[],"hitTerms":[],"ratio":0}]},{"nodeId":"n-route-determine","reported":1,"recomputed":1,"anchored":4,"total":4,"unanchored":[]},{"nodeId":"n-next-hop","reported":0.75,"recomputed":0.75,"anchored":3,"total":4,"unanchored":[{"id":"s3","terms":[],"hitTerms":[],"ratio":0}]},{"nodeId":"n-arp","reported":1,"recomputed":1,"anchored":5,"total":5,"unanchored":[]},{"nodeId":"n-proxy-arp","reported":1,"recomputed":1,"anchored":4,"total":4,"unanchored":[]},{"nodeId":"n-gratuitous-arp","reported":0.8333333333333334,"recomputed":0.8333333333333334,"anchored":5,"total":6,"unanchored":[{"id":"s2","terms":[],"hitTerms":[],"ratio":0}]},{"nodeId":"n-arp-security","reported":1,"recomputed":1,"anchored":5,"total":5,"unanchored":[]},{"nodeId":"n-topology","reported":0.3333333333333333,"recomputed":0.3333333333333333,"anchored":2,"total":6,"unanchored":[{"id":"s2","terms":[],"hitTerms":[],"ratio":0},{"id":"s3","terms":[],"hitTerms":[],"ratio":0},{"id":"s4","terms":[],"hitTerms":[],"ratio":0},{"id":"s5","terms":[],"hitTerms":[],"ratio":0}]},{"nodeId":"n-six-steps","reported":0.5,"recomputed":0.5,"anchored":3,"total":6,"unanchored":[{"id":"s2","terms":["RIB"],"hitTerms":[],"ratio":0},{"id":"s4","terms":[],"hitTerms":[],"ratio":0},{"id":"s6","terms":[],"hitTerms":[],"ratio":0}]},{"nodeId":"n-step1","reported":0.6,"recomputed":0.6,"anchored":3,"total":5,"unanchored":[{"id":"s1","terms":["subnet","route determination","remote destination","host","router"],"hitTerms":["route determination"],"ratio":0.2},{"id":"s2","terms":["remote destination","route table","gateway","router"],"hitTerms":["route table"],"ratio":0.25}]},{"nodeId":"n-step2-3","reported":1,"recomputed":1,"anchored":5,"total":5,"unanchored":[]},{"nodeId":"n-step4-6","reported":1,"recomputed":1,"anchored":5,"total":5,"unanchored":[]},{"nodeId":"n-dns","reported":0.75,"recomputed":0.75,"anchored":3,"total":4,"unanchored":[{"id":"s3","terms":[],"hitTerms":[],"ratio":0}]},{"nodeId":"n-rip","reported":1,"recomputed":1,"anchored":5,"total":5,"unanchored":[]},{"nodeId":"n-admin-distance","reported":0.75,"recomputed":0.75,"anchored":3,"total":4,"unanchored":[{"id":"s4","terms":[],"hitTerms":[],"ratio":0}]},{"nodeId":"n-eigrp","reported":1,"recomputed":1,"anchored":5,"total":5,"unanchored":[]},{"nodeId":"n-ecmp","reported":1,"recomputed":1,"anchored":4,"total":4,"unanchored":[]},{"nodeId":"n-redistribution","reported":0.75,"recomputed":0.75,"anchored":3,"total":4,"unanchored":[{"id":"s3","terms":[],"hitTerms":[],"ratio":0}]},{"nodeId":"n-ospf-overview","reported":1,"recomputed":1,"anchored":5,"total":5,"unanchored":[]},{"nodeId":"n-ospf-neighbor","reported":1,"recomputed":1,"anchored":5,"total":5,"unanchored":[]},{"nodeId":"n-bgp","reported":1,"recomputed":1,"anchored":5,"total":5,"unanchored":[]},{"nodeId":"n-acl","reported":1,"recomputed":1,"anchored":4,"total":4,"unanchored":[]},{"nodeId":"n-dhcp-relay","reported":1,"recomputed":1,"anchored":4,"total":4,"unanchored":[]},{"nodeId":"n-secondary-address","reported":0.3333333333333333,"recomputed":0.3333333333333333,"anchored":2,"total":6,"unanchored":[{"id":"s2","terms":[],"hitTerms":[],"ratio":0},{"id":"s3","terms":[],"hitTerms":[],"ratio":0},{"id":"s4","terms":[],"hitTerms":[],"ratio":0},{"id":"s5","terms":[],"hitTerms":[],"ratio":0}]},{"nodeId":"n-unnumbered","reported":1,"recomputed":1,"anchored":4,"total":4,"unanchored":[]},{"nodeId":"n-ipv6-motivation","reported":1,"recomputed":1,"anchored":4,"total":4,"unanchored":[]},{"nodeId":"n-ipv6-header","reported":0.8333333333333334,"recomputed":0.8333333333333334,"anchored":5,"total":6,"unanchored":[{"id":"s6","terms":[],"hitTerms":[],"ratio":0}]},{"nodeId":"n-ipv6-addressing","reported":1,"recomputed":1,"anchored":4,"total":4,"unanchored":[]},{"nodeId":"n-ipv6-nd","reported":1,"recomputed":1,"anchored":6,"total":6,"unanchored":[]},{"nodeId":"n-ipv6-routing","reported":0.8,"recomputed":0.8,"anchored":4,"total":5,"unanchored":[{"id":"s4","terms":[],"hitTerms":[],"ratio":0}]},{"nodeId":"n-ipv6-transition","reported":1,"recomputed":1,"anchored":5,"total":5,"unanchored":[]},{"nodeId":"n-multicast-basics","reported":1,"recomputed":1,"anchored":5,"total":5,"unanchored":[]},{"nodeId":"n-igmp-mld","reported":0.3333333333333333,"recomputed":0.3333333333333333,"anchored":2,"total":6,"unanchored":[{"id":"s2","terms":[],"hitTerms":[],"ratio":0},{"id":"s3","terms":[],"hitTerms":[],"ratio":0},{"id":"s4","terms":[],"hitTerms":[],"ratio":0},{"id":"s5","terms":[],"hitTerms":[],"ratio":0}]},{"nodeId":"n-multicast-routing","reported":1,"recomputed":1,"anchored":5,"total":5,"unanchored":[]},{"nodeId":"n-rsvp","reported":0.5,"recomputed":0.5,"anchored":3,"total":6,"unanchored":[{"id":"s2","terms":[],"hitTerms":[],"ratio":0},{"id":"s4","terms":[],"hitTerms":[],"ratio":0},{"id":"s5","terms":[],"hitTerms":[],"ratio":0}]},{"nodeId":"n-mpls","reported":0.8333333333333334,"recomputed":0.8333333333333334,"anchored":5,"total":6,"unanchored":[{"id":"s5","terms":[],"hitTerms":[],"ratio":0}]},{"nodeId":"n-vrrp","reported":1,"recomputed":1,"anchored":5,"total":5,"unanchored":[]}]}
```

**判定**：PASS。输出 `pass:true`、`lectureCount:50`、`schemaInvalid:0`、`reportedMismatch:0`、`meanSourceCoverage:0.8153333333333335 ≥ 0.75`，并给出分布 `{lt_0_6:9, from_0_6_to_0_75:3, from_0_75_to_0_9:12, ge_0_9:26}` 与逐节点重算。

### AC2

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/qa-web06-agent08/a08-ac2.ts
```

**真实输出**

```text
{"check":"a08_ac2_every_section_has_legal_evidence","pass":true,"gold":{"lectureCount":50,"sectionTotal":244,"missingEvidenceSections":0,"schemaInvalid":0,"badSections":[],"calcDerivationTotal":8,"calcDerivationMissingWorkedExample":0,"calcDerivationBadEvidence":0,"calcWorkedExampleDetails":[{"nodeId":"n-distance-vector","present":true,"legalEvidenceCount":2,"steps":5},{"nodeId":"n-ipv4-header","present":true,"legalEvidenceCount":1,"steps":5},{"nodeId":"n-subnet-mask","present":true,"legalEvidenceCount":1,"steps":4},{"nodeId":"n-vlsm","present":true,"legalEvidenceCount":1,"steps":5},{"nodeId":"n-route-determine","present":true,"legalEvidenceCount":1,"steps":5},{"nodeId":"n-eigrp","present":true,"legalEvidenceCount":1,"steps":5},{"nodeId":"n-ipv6-header","present":true,"legalEvidenceCount":1,"steps":6},{"nodeId":"n-multicast-routing","present":true,"legalEvidenceCount":1,"steps":5}]},"ghost":{"requests":1,"outline":[{"id":"s1","evidence":[{"docId":"d1","page":1,"blocks":["b1","b2"]}]},{"id":"s2","evidence":[{"docId":"d1","page":1,"blocks":["b2"]}]},{"id":"s3","evidence":[{"docId":"d1","page":1,"blocks":["b4"]}]}],"missingEvidenceSections":0,"warnings":["S8: 段落 s1 证据缺失或非法，已回填原页真实块以保留依据"],"schemaValid":true}}
```

**判定**：PASS。输出 `pass:true`、`gold.sectionTotal:244`、`gold.missingEvidenceSections:0`、`gold.schemaInvalid:0`、8 个计算/推导型 `workedExample` 合法（`calcDerivationMissingWorkedExample:0`、`calcDerivationBadEvidence:0`）；幽灵证据 `ghost.missingEvidenceSections:0` 并回填真实块。

### AC3

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/qa-web06-agent08/a08-ac3.ts
```

**真实输出**

```text
{"check":"a08_ac3_speakable_plain_text_preserves_terms_math_punctuation","pass":true,"sampleChecks":{"inputHasMarkdown":true,"outputHasMarkdown":false,"sanitized":"子网划分要点 CIDR 表示无类别域间路由，subnet mask 有 32 位 使用 subnet mask 计算网络地址 注意：x^2 + y^2 ≤ r^2，α 与 ∑ 保持原样 a*b 与 x_1 和 distance-vector 以及 O(n) 详见 CIDR 文档 与 旧说法","noHash":true,"noBold":true,"noBacktick":true,"noBlockquote":true,"noLinkSyntax":true,"noStrikethrough":true,"keepsCIDR":true,"keepsSubnetMask":true,"keepsMath":true,"keepsAlpha":true,"keepsSum":true,"keepsAsteriskMath":true,"keepsSubscript":true,"keepsHyphenTerm":true,"keepsBigO":true},"plainChecks":[{"sample":"若 a*b = 12，则 f(x) = x² + 1，α ≤ β；O(n) 复杂度。","hasMarkdown":false,"unchanged":true,"sanitized":"若 a*b = 12，则 f(x) = x² + 1，α ≤ β；O(n) 复杂度。"},{"sample":"OSPF cost = 10^8 / bandwidth，链路更快则 cost 更低。","hasMarkdown":false,"unchanged":true,"sanitized":"OSPF cost = 10^8 / bandwidth，链路更快则 cost 更低。"},{"sample":"变量 x_1 与 x_2 满足 y = kx + b（k ≠ 0）。","hasMarkdown":false,"unchanged":true,"sanitized":"变量 x_1 与 x_2 满足 y = kx + b（k ≠ 0）。"},{"sample":"distance-vector 与 link-state 两类路由协议，比值 3/4 = 0.75。","hasMarkdown":false,"unchanged":true,"sanitized":"distance-vector 与 link-state 两类路由协议，比值 3/4 = 0.75。"}],"lectureCheck":{"bodies":[{"id":"s1","title":"基础","body":"核心概念 OSPF 通过 LSA 泛洪；Dijkstra 建树。","hasMd":false,"hasMdTitle":false},{"id":"s2","title":"成本公式","body":"cost = 10^8 / bandwidth，故 α ≤ β、O(n)、a*b 保持。","hasMd":false,"hasMdTitle":false},{"id":"s3","title":"区域","body":"每个区域通过 area border router 连接 backbone area。","hasMd":false,"hasMdTitle":false}],"tldr":"OSPF 是链路状态协议。","pitfalls":["不要把 OSPF 当距离矢量协议。","cost 与 bandwidth 成反比。"],"memoryHook":"Flood LSAs, run Dijkstra","anyMarkdown":false},"gold":{"lectures":50,"sections":244,"markdownSections":0,"bad":[]}}
```

**判定**：PASS。输出 `pass:true`；`sampleChecks` 所有 Markdown 结构清除标志为 true 且 `keepsCIDR/subnet mask/math/α/∑/a*b/x_1/distance-vector/O(n)` 为 true；`plainChecks` 4 条 `hasMarkdown=false, unchanged=true`；`lectureCheck.anyMarkdown=false`；`gold.sections:244, markdownSections:0`。

### AC4

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/qa-web06-agent08/a08-ac4.ts
```

**真实输出**

```text
{"check":"a08_ac4_degraded_outline_with_source_evidence","pass":true,"modelUnavailable":{"label":"model_unavailable","status":"degraded","degraded":true,"degradedReason":"LLM_UPSTREAM_ERROR","llmCalls":1,"outlineLength":4,"sectionBodies":["OSPF is a link-state routing protocol. Link-state routers flood LSAs and run Dijkstra to build the shortest-path tree.","The OSPF cost metric is 10^8 / bandwidth, so faster links have lower cost.","Exam tip: remember LSAs and Dijkstra for OSPF.","Each area connects to the backbone area 0 through an area border router (ABR)."],"sectionEvidenceLegalCounts":[1,1,1,1],"sectionResolved":[[{"page":1,"blocks":["b1"],"resolvedText":["OSPF is a link-state routing protocol. Link-state routers flood LSAs and run Dijkstra to build the shortest-path tree."]}],[{"page":1,"blocks":["b2"],"resolvedText":["The OSPF cost metric is 10^8 / bandwidth, so faster links have lower cost."]}],[{"page":1,"blocks":["b3"],"resolvedText":["Exam tip: remember LSAs and Dijkstra for OSPF."]}],[{"page":2,"blocks":["b4"],"resolvedText":["Each area connects to the backbone area 0 through an area border router (ABR)."]}]],"schemaValid":true,"jsonRoundTripValid":true,"pitfalls":2,"selfCheck":3,"workedExamplePresent":false,"workedExampleLegalEvidence":0,"warnings":["S8: LLM_UPSTREAM_ERROR，已降级为原文大纲（status=degraded）"],"consumerFields":{"hasTldr":true,"hasNodeId":true,"hasContentHash":true,"hasSourceCoverage":true,"hasStatus":true},"pass":true,"sourceBlocks":4},"budgetThrown":{"label":"budget_exceeded_call","status":"degraded","degraded":true,"degradedReason":"TOKEN_BUDGET_EXCEEDED","llmCalls":1,"outlineLength":4,"sectionBodies":["OSPF is a link-state routing protocol. Link-state routers flood LSAs and run Dijkstra to build the shortest-path tree.","The OSPF cost metric is 10^8 / bandwidth, so faster links have lower cost.","Exam tip: remember LSAs and Dijkstra for OSPF.","Each area connects to the backbone area 0 through an area border router (ABR)."],"sectionEvidenceLegalCounts":[1,1,1,1],"sectionResolved":[[{"page":1,"blocks":["b1"],"resolvedText":["OSPF is a link-state routing protocol. Link-state routers flood LSAs and run Dijkstra to build the shortest-path tree."]}],[{"page":1,"blocks":["b2"],"resolvedText":["The OSPF cost metric is 10^8 / bandwidth, so faster links have lower cost."]}],[{"page":1,"blocks":["b3"],"resolvedText":["Exam tip: remember LSAs and Dijkstra for OSPF."]}],[{"page":2,"blocks":["b4"],"resolvedText":["Each area connects to the backbone area 0 through an area border router (ABR)."]}]],"schemaValid":true,"jsonRoundTripValid":true,"pitfalls":2,"selfCheck":3,"workedExamplePresent":false,"workedExampleLegalEvidence":0,"warnings":["S8: TOKEN_BUDGET_EXCEEDED，已降级为原文大纲（status=degraded）"],"consumerFields":{"hasTldr":true,"hasNodeId":true,"hasContentHash":true,"hasSourceCoverage":true,"hasStatus":true},"pass":true,"sourceBlocks":4},"budgetPre":{"label":"budget_exhausted_flag","status":"degraded","degraded":true,"degradedReason":"TOKEN_BUDGET_EXCEEDED","llmCalls":0,"outlineLength":4,"sectionBodies":["OSPF is a link-state routing protocol. Link-state routers flood LSAs and run Dijkstra to build the shortest-path tree.","The OSPF cost metric is 10^8 / bandwidth, so faster links have lower cost.","Exam tip: remember LSAs and Dijkstra for OSPF.","Each area connects to the backbone area 0 through an area border router (ABR)."],"sectionEvidenceLegalCounts":[1,1,1,1],"sectionResolved":[[{"page":1,"blocks":["b1"],"resolvedText":["OSPF is a link-state routing protocol. Link-state routers flood LSAs and run Dijkstra to build the shortest-path tree."]}],[{"page":1,"blocks":["b2"],"resolvedText":["The OSPF cost metric is 10^8 / bandwidth, so faster links have lower cost."]}],[{"page":1,"blocks":["b3"],"resolvedText":["Exam tip: remember LSAs and Dijkstra for OSPF."]}],[{"page":2,"blocks":["b4"],"resolvedText":["Each area connects to the backbone area 0 through an area border router (ABR)."]}]],"schemaValid":true,"jsonRoundTripValid":true,"pitfalls":2,"selfCheck":3,"workedExamplePresent":false,"workedExampleLegalEvidence":0,"warnings":["S8: TOKEN_BUDGET_EXCEEDED，已降级为原文大纲（status=degraded）"],"consumerFields":{"hasTldr":true,"hasNodeId":true,"hasContentHash":true,"hasSourceCoverage":true,"hasStatus":true},"pass":true,"sourceBlocks":4,"preCalls":0},"shortSourcePageD10":{"label":"short_source_page_D10","status":"degraded","degraded":true,"degradedReason":"TOKEN_BUDGET_EXCEEDED","llmCalls":1,"outlineLength":3,"sectionBodies":["OSPF","uses","LSAs."],"sectionEvidenceLegalCounts":[1,1,1],"sectionResolved":[[{"page":1,"blocks":["only"],"resolvedText":["OSPF uses LSAs."]}],[{"page":1,"blocks":["only"],"resolvedText":["OSPF uses LSAs."]}],[{"page":1,"blocks":["only"],"resolvedText":["OSPF uses LSAs."]}]],"schemaValid":true,"jsonRoundTripValid":true,"pitfalls":2,"selfCheck":3,"workedExamplePresent":false,"workedExampleLegalEvidence":0,"warnings":["S8: TOKEN_BUDGET_EXCEEDED，已降级为原文大纲（status=degraded）"],"consumerFields":{"hasTldr":true,"hasNodeId":true,"hasContentHash":true,"hasSourceCoverage":true,"hasStatus":true},"pass":true,"sourceBlocks":1},"shortSourcePageMultiSentenceD10":{"label":"short_source_page_multi_sentence_D10","status":"degraded","degraded":true,"degradedReason":"LLM_UPSTREAM_ERROR","llmCalls":1,"outlineLength":3,"sectionBodies":["OSPF floods LSAs.","Routers run Dijkstra.","Faster links have lower cost."],"sectionEvidenceLegalCounts":[1,1,1],"sectionResolved":[[{"page":1,"blocks":["only"],"resolvedText":["OSPF floods LSAs. Routers run Dijkstra. Faster links have lower cost."]}],[{"page":1,"blocks":["only"],"resolvedText":["OSPF floods LSAs. Routers run Dijkstra. Faster links have lower cost."]}],[{"page":1,"blocks":["only"],"resolvedText":["OSPF floods LSAs. Routers run Dijkstra. Faster links have lower cost."]}]],"schemaValid":true,"jsonRoundTripValid":true,"pitfalls":2,"selfCheck":3,"workedExamplePresent":false,"workedExampleLegalEvidence":0,"warnings":["S8: LLM_UPSTREAM_ERROR，已降级为原文大纲（status=degraded）"],"consumerFields":{"hasTldr":true,"hasNodeId":true,"hasContentHash":true,"hasSourceCoverage":true,"hasStatus":true},"pass":true,"sourceBlocks":1},"note":"LearnView is placeholder in WEB-06 baseline; LectureSchema.parse + JSON round-trip + fields consumed by web lecture store/learn view (outline/tldr/selfCheck/pitfalls/sourceCoverage/status) verified."}
```

**判定**：PASS。输出 `pass:true`；`modelUnavailable`、`budgetThrown`、`budgetPre`（`preCalls:0`）均 `status:"degraded"`、`outlineLength:4`、`sectionEvidenceLegalCounts:[1,1,1,1]`、`schemaValid:true`、`jsonRoundTripValid:true`、`consumerFields` 全 true；`shortSourcePageD10`/`shortSourcePageMultiSentenceD10` 均 `outlineLength:3`、`sectionEvidenceLegalCounts:[1,1,1]` 且 `sectionResolved` 回查原块文本。

### AC5

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/qa-web06-agent08/a08-ac5.ts
```

**真实输出**

```text
{"check":"a08_ac5_targeted_rewrite_only_changes_unanchored","pass":true,"anchorSectionBefore":{"id":"s1","title":"Anchor section","body":"OSPF floods LSAs and runs Dijkstra on the link-state database.","evidence":[{"docId":"d1","page":1,"blocks":["b1"]}]},"anchorSectionAfter":{"id":"s1","title":"Anchor section","body":"OSPF floods LSAs and runs Dijkstra on the link-state database.","evidence":[{"docId":"d1","page":1,"blocks":["b1"]}]},"anchorSectionDiff":"","rewrittenSectionIds":["s2","s3"],"success":{"requests":[{"tier":"reasoning","stepKey":"S8:n-ospf"},{"tier":"reasoning","stepKey":"S8:n-ospf:rewrite"}],"rewriteUserPreview":" | 第 2 轮定向重写：只重写下列未达标段落，不得改动其他段落。请只输出 JSON： | {\"sections\":[{\"id\":\"原 id\",\"title\":\"...\",\"body\":\"...\",\"formula\":\"...\",\"speech\":\"...\",\"evidence\":[{\"page\":1,\"blocks\":[\"b1\"]}]}]} | 每个 section 必须保留原 id，body 为纯文本（不要 Markdown），evidence 只能引用上面原页块中的 page+blocks。 | 未达标段： | - id=s2 标题=Ungrounded A 正文=这是一段没有任何术语的无关内容。 | - id=s3 标题=Ungrounded B 正文=另一段缺少术语依据的内容。","usedRewrite":true,"llmCalls":2,"status":"verified","sourceCoverage":1,"outline":[{"id":"s1","title":"Anchor section","body":"OSPF floods LSAs and runs Dijkstra on the link-state database.","evidence":[{"docId":"d1","page":1,"blocks":["b1"]}]},{"id":"s2","title":"Rewritten A","body":"Each area connects to the backbone area through an area border router.","evidence":[{"docId":"d1","page":1,"blocks":["b3"]}]},{"id":"s3","title":"Rewritten B","body":"OSPF floods LSAs so every router can run Dijkstra.","evidence":[{"docId":"d1","page":1,"blocks":["b1"]}]}]},"baseline":{"usedRewrite":false,"llmCalls":2,"status":"degraded","warnings":["S8: 定向重写失败（REWRITE_FAILED），保留首轮段落","S8: sourceCoverage=0.3333 低于 0.6，讲义标记 degraded"]},"stillBad":{"requests":2,"usedRewrite":true,"status":"degraded","sourceCoverage":0.3333333333333333,"llmCalls":2}}
```

**判定**：PASS。输出 `pass:true`；`anchorSectionBefore` 与 `anchorSectionAfter` 相同、`anchorSectionDiff:""`；`rewrittenSectionIds:["s2","s3"]`；`success.requests` 为 `S8:n-ospf` 与 `S8:n-ospf:rewrite`，重写 user 只列 `id=s2`/`id=s3`；`stillBad.requests:2`、`status:"degraded"`。

### AC6

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/qa-web06-agent08/a08-ac6.ts
```

**真实输出**

```text
{"check":"a08_ac6_quiz_generation_admission_ordinary_upload_course","pass":false,"enumeratedChecksPass":true,"templateFalsePositiveFree":false,"manual":{"llmCalls":0,"stubCalls":0,"itemCount":1,"items":[{"id":"q-manual-1","courseId":"upload-course","chapterId":"ch1","nodeId":"u-manual","qtype":"single_choice","stem":"Which protocol floods LSAs to share topology?","options":[{"key":"A","text":"OSPF"},{"key":"B","text":"DNS"}],"answerKey":"A","explanation":"OSPF floods LSAs.","evidence":[{"docId":"u1","page":1,"blocks":["p1"]}],"trustTier":"human_verified","usage":"diagnostic"}],"trustTier":"human_verified","usage":"diagnostic","validated":true,"legalEvidence":{"total":1,"legal":1,"invalid":[]},"warnings":[]},"template":{"llmCalls":0,"stubCalls":0,"itemCount":1,"item":{"id":"q-upload-course-u-calc-template-cidr-1","courseId":"upload-course","chapterId":"ch1","nodeId":"u-calc","qtype":"numeric_fill","stem":"一个 IPv4 前缀 /26 包含多少个可用主机地址？","answerKey":"62","numericTolerance":0.62,"explanation":"IPv4 地址共 32 位，主机位为 6 位，可用主机数 2^6 - 2 = 62。","evidence":[{"docId":"u1","page":2,"blocks":["p2"]}],"trustTier":"template_generated","usage":"inline"},"trustTier":"template_generated","usage":"inline","validated":true,"legalEvidence":{"total":1,"legal":1,"invalid":[]},"stats":{"manualCount":0,"templateCount":1,"aiCandidateCount":0,"aiVerifiedCount":0,"aiRejectedCount":0,"openSelfCheckCount":0,"llmCalls":0}},"aiConsistent":{"requestTiers":["reasoning","verify"],"llmCalls":2,"itemCount":1,"item":{"id":"q-upload-course-u-ai-ai-1","courseId":"upload-course","chapterId":"ch1","nodeId":"u-ai","qtype":"single_choice","stem":"Which transport protocol uses a three-way handshake?","options":[{"key":"A","text":"UDP"},{"key":"B","text":"TCP"},{"key":"C","text":"ICMP"},{"key":"D","text":"DNS"}],"answerKey":"B","explanation":"SECRET_EXPLANATION_XYZ_不要泄露","evidence":[{"docId":"u1","page":3,"blocks":["p3"]}],"trustTier":"ai_dual_verified","usage":"inline"},"trustTier":"ai_dual_verified","usage":"inline","validated":true,"legalEvidence":{"total":1,"legal":1,"invalid":[]},"stats":{"manualCount":0,"templateCount":0,"aiCandidateCount":1,"aiVerifiedCount":1,"aiRejectedCount":0,"openSelfCheckCount":0,"llmCalls":2},"verifyLeak":{"userHasAnswerKeyWord":false,"userHasExplanationWord":false,"userHasSecret":false,"systemHasAnswerKeyWord":false,"systemHasSecret":false,"userHasAnswerField":false,"userContainsStem":true,"userContainsOptions":true,"userContainsSource":true},"verifyUserText":"请仅根据下列题干、选项与原页块独立作答，不要参考任何未提供的答案。\n题型：single_choice\n题干：Which transport protocol uses a three-way handshake?\n选项：\nA. UDP\nB. TCP\nC. ICMP\nD. DNS\n\n原页块：\n[doc=u1 page=3 block=p3 kind=text]\nTCP uses a three-way handshake: SYN, SYN-ACK, ACK.\n\n只输出 JSON：{\"answer\":\"...\"}"},"aiInconsistent":{"llmCalls":2,"itemCount":0,"degraded":true,"stats":{"manualCount":0,"templateCount":0,"aiCandidateCount":1,"aiVerifiedCount":0,"aiRejectedCount":1,"openSelfCheckCount":2,"llmCalls":2},"warnings":["S9: AI 候选题 #1 盲验答案不一致（通道 A=B，通道 B=A），未入库","S9: 未获得可入库客观题，降级为不计分的开放自检（L0）"],"requestTiers":["reasoning","verify"],"verifyUser":"请仅根据下列题干、选项与原页块独立作答，不要参考任何未提供的答案。\n题型：single_choice\n题干：How many bits are in an IPv4 subnet mask?\n选项：\nA. 16\nB. 32\n\n原页块：\n[doc=u1 page=4 block=p4 kind=text]\nA subnet mask has 32 bits.\n\n只输出 JSON：{\"answer\":\"...\"}","openSelfChecks":[{"id":"open-upload-course-u-inconsistent-1","courseId":"upload-course","nodeId":"u-inconsistent","prompt":"请用自己的话解释“Subnet mask bits”的核心概念。","scoring":"unscored"},{"id":"open-upload-course-u-inconsistent-2","courseId":"upload-course","nodeId":"u-inconsistent","prompt":"请结合原页内容，举一个“Subnet mask bits”的应用或例子。","scoring":"unscored"}],"allOpenUnscored":true},"batch":{"itemCount":3,"perNode":[{"nodeId":"u-manual","count":1,"trustTiers":["human_verified"],"usages":["diagnostic"],"ids":["q-manual-1"],"validated":true},{"nodeId":"u-calc","count":1,"trustTiers":["template_generated"],"usages":["diagnostic"],"ids":["q-upload-course-u-calc-template-cidr-1"],"validated":true},{"nodeId":"u-ai","count":1,"trustTiers":["ai_dual_verified"],"usages":["diagnostic"],"ids":["q-upload-course-u-ai-ai-1"],"validated":true}],"degradedNodeIds":[],"openSelfChecks":[],"stats":{"manualCount":1,"templateCount":1,"aiCandidateCount":1,"aiVerifiedCount":1,"aiRejectedCount":0,"openSelfCheckCount":0,"llmCalls":2,"nodeCount":3,"itemCount":3},"legalEvidence":{"total":3,"legal":3,"invalid":[]},"aiVerifyRequestsForCalc":0,"aiVerifyRequestsForAi":2,"requestStepKeys":["reasoning:S9:u-ai:generate","verify:S9:u-ai:verify:1"]},"l0":{"noClient":{"itemCount":0,"degraded":true,"openSelfChecks":[{"id":"open-upload-course-u-l0-1","courseId":"upload-course","nodeId":"u-l0","prompt":"请用自己的话解释“DNS resolution”的核心概念。","scoring":"unscored"},{"id":"open-upload-course-u-l0-2","courseId":"upload-course","nodeId":"u-l0","prompt":"请结合原页内容，举一个“DNS resolution”的应用或例子。","scoring":"unscored"}],"allUnscored":true,"warnings":["S9: 缺少模型客户端，跳过 AI 出题","S9: 未获得可入库客观题，降级为不计分的开放自检（L0）"],"llmCalls":0},"budgetThrown":{"itemCount":0,"degraded":true,"openSelfChecks":[{"id":"open-upload-course-u-l0-1","courseId":"upload-course","nodeId":"u-l0","prompt":"请用自己的话解释“DNS resolution”的核心概念。","scoring":"unscored"},{"id":"open-upload-course-u-l0-2","courseId":"upload-course","nodeId":"u-l0","prompt":"请结合原页内容，举一个“DNS resolution”的应用或例子。","scoring":"unscored"}],"allUnscored":true,"warnings":["S9: AI 出题失败（TOKEN_BUDGET_EXCEEDED）","S9: 未获得可入库客观题，降级为不计分的开放自检（L0）"],"calls":1},"budgetFlag":{"itemCount":0,"degraded":true,"openSelfChecks":[{"id":"open-upload-course-u-l0-1","courseId":"upload-course","nodeId":"u-l0","prompt":"请用自己的话解释“DNS resolution”的核心概念。","scoring":"unscored"},{"id":"open-upload-course-u-l0-2","courseId":"upload-course","nodeId":"u-l0","prompt":"请结合原页内容，举一个“DNS resolution”的应用或例子。","scoring":"unscored"}],"allUnscored":true,"warnings":["S9: TOKEN_BUDGET_EXCEEDED，跳过 AI 出题","S9: 未获得可入库客观题，降级为不计分的开放自检（L0）"],"calls":0}},"usageThreeStates":[{"requestedUsage":"diagnostic","itemCount":1,"trustTier":"template_generated","usage":"diagnostic","answerKey":"11","numericTolerance":0.11,"evidence":[{"docId":"u1","page":5,"blocks":["p5"]}],"validated":true},{"requestedUsage":"inline","itemCount":1,"trustTier":"template_generated","usage":"inline","answerKey":"11","numericTolerance":0.11,"evidence":[{"docId":"u1","page":5,"blocks":["p5"]}],"validated":true},{"requestedUsage":"selfcheck","itemCount":1,"trustTier":"template_generated","usage":"selfcheck","answerKey":"11","numericTolerance":0.11,"evidence":[{"docId":"u1","page":5,"blocks":["p5"]}],"validated":true}],"numericTolerance":{"functionValues":{"zero":0.01,"minus200":2,"sixtyTwo":0.62,"onePointFive":0.015},"answersAgree":{"singleCase":true,"singleMismatch":false,"boolCase":true,"numericEqual":true},"manualNumeric":{"id":"q-num-manual","courseId":"upload-course","chapterId":"ch1","nodeId":"u-num","qtype":"numeric_fill","stem":"What is the default numeric tolerance for answer -200?","answerKey":"-200","numericTolerance":2,"explanation":"OSPF floods LSAs.","evidence":[{"docId":"u1","page":7,"blocks":["p7"]}],"trustTier":"human_verified","usage":"inline"},"manualNumericValidated":true,"aiNumeric":{"id":"q-upload-course-u-num-ai-1","courseId":"upload-course","chapterId":"ch1","nodeId":"u-num","qtype":"numeric_fill","stem":"What is the numeric value?","answerKey":"0","numericTolerance":0.01,"explanation":"zero","evidence":[{"docId":"u1","page":7,"blocks":["p7"]}],"trustTier":"ai_dual_verified","usage":"inline"},"aiNumericValidated":true},"templateFalsePositiveProbe":{"text":"The exam is on 2026/12/21 and the score weight is 1/2.","llmCalls":0,"stubCalls":0,"itemCount":1,"items":[{"id":"q-upload-course-u-date-template-cidr-1","courseId":"upload-course","chapterId":"ch1","nodeId":"u-date","qtype":"numeric_fill","stem":"一个 IPv4 前缀 /12 包含多少个可用主机地址？","answerKey":"1048574","numericTolerance":10485.74,"explanation":"IPv4 地址共 32 位，主机位为 20 位，可用主机数 2^20 - 2 = 1048574。","evidence":[{"docId":"u1","page":8,"blocks":["p8"]}],"trustTier":"template_generated","usage":"diagnostic"}],"degraded":false,"warnings":[],"stats":{"manualCount":0,"templateCount":1,"aiCandidateCount":0,"aiVerifiedCount":0,"aiRejectedCount":0,"openSelfCheckCount":0,"llmCalls":0}}}
```

**附加命令（真实金标前 5 节点 S9 样本）**

```bash
cd H:/ExamGraph && pnpm agent08:gold --s9-only
```

**真实输出**

```text
$ tsx scripts/agent08-gold.ts "--s9-only"
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=3037 outChars=1362
[provider] tier=verify model=qwen3.8-flash elapsedMs=501 outChars=14
{"nodeId":"n-internetwork","itemCount":1,"trustTiers":["ai_dual_verified"],"usages":["inline"],"openSelfChecks":0,"warnings":[]}
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=3334 outChars=1238
[provider] tier=verify model=qwen3.8-flash elapsedMs=811 outChars=14
{"nodeId":"n-l2-switch","itemCount":1,"trustTiers":["ai_dual_verified"],"usages":["inline"],"openSelfChecks":0,"warnings":[]}
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=2990 outChars=602
[provider] tier=verify model=qwen3.8-flash elapsedMs=725 outChars=14
{"nodeId":"n-router","itemCount":1,"trustTiers":["ai_dual_verified"],"usages":["inline"],"openSelfChecks":0,"warnings":[]}
{"nodeId":"n-encapsulation","itemCount":1,"trustTiers":["template_generated"],"usages":["inline"],"openSelfChecks":0,"warnings":[]}
{"nodeId":"n-distance-vector","itemCount":1,"trustTiers":["template_generated"],"usages":["inline"],"openSelfChecks":0,"warnings":[]}
{"s9ReportPath":"H:\\ExamGraph\\.tmp\\workflow\\agent08\\s9-report.json"}
```

**附加命令（上述真实样本证据块回查）**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/qa-web06-agent08/inspect-gold-s9.ts
```

**真实输出**

```text
=== node=n-internetwork type=concept pageSpan={"docId":"tcpip-2026-pptx","from":6,"to":7}
ITEM q-tcpip-routing-2026-n-internetwork-ai-1 tier=ai_dual_verified stem=According to the course materials, what is the primary reason internetworks exist in modern networks (2026 context)? answerKey=A
  EVIDENCE page=6 block=sp2 kind=text text="Heterogeneity: the reason internetworks exist" caption=null
  EVIDENCE page=6 block=note!sp3 kind=note text="In the 1999 slide the heterogeneity was in the protocols: Token Ring and Ethernet segments carrying TCP/IP and NetWare at the same time. Today the heterogeneity is in the links (Ethernet, Wi-Fi, fiber, 5G, WAN) and in the administrative domains (campus, data center, public clouds), while the network layer converged on IP.\n\nThe role of the interconnection devices is still the same: let stations on different links communicate as if they were on a single logical network.\n\n2026 update: Token Ring (IEEE 802.5) and FDDI stopped being manufactured in the 2000s; NetWare/IPX was discontinued by Novell. Both appear in the original diagram and were replaced." caption=null
=== node=n-l2-switch type=concept pageSpan={"docId":"tcpip-2026-pptx","from":8,"to":12}
ITEM q-tcpip-routing-2026-n-l2-switch-ai-1 tier=ai_dual_verified stem=According to the course material, what is the primary mechanism a Layer 2 switch uses to avoid permanent loops in a network with redundant links? answerKey=B
  EVIDENCE page=11 block=sp24 kind=text text="The initial communication from A to B is a broadcast (e.g., ARP Request): every switch floods it, every station examines it\nAfter B replies, the switches know the MACs and forward only along the learned path\nRedundant links are held in standby by Spanning Tree (IEEE 802.1D/802.1w): with no TTL in the frame, an L2 loop would be permanent\nThe whole set forms a single broadcast domain (one VLAN)" caption=null
  EVIDENCE page=11 block=note!sp3 kind=note text="Example: user A wants to talk to user B through two switches. The initial communication (ARP, for instance) is a broadcast, which every switch floods. So every segment and every station receives and examines the broadcast. Once B answers, the switches have learned the MACs of A and B and forward the unicast frames only along the needed path.\n\nRedundant paths (the dashed links) are blocked by Spanning Tree to avoid Layer 2 loops, which would be catastrophic because the Ethernet frame has no TTL.\n\n2026 update: the original STP (802.1D) took 30 to 50 s to converge; RSTP (802.1w, 2001) converges in seconds and MSTP (802.1s) handles groups of VLANs. In data centers STP was replaced by IP fabrics with EVPN/VXLAN." caption=null
=== node=n-router type=concept pageSpan={"docId":"tcpip-2026-pptx","from":13,"to":16}
ITEM q-tcpip-routing-2026-n-router-ai-1 tier=ai_dual_verified stem=根据课件描述，路由器的控制平面（control plane）和数据平面（data plane）在功能上有何主要区别？ answerKey=A
  EVIDENCE page=15 block=sp5 kind=text text="Control plane (CPU, software)" caption=null
  EVIDENCE page=15 block=sp7 kind=text text="Routing protocols\n(OSPF, BGP, ...)" caption=null
  EVIDENCE page=15 block=sp8 kind=text text="RIB: routing table\n(every learned route)" caption=null
  EVIDENCE page=15 block=sp16 kind=text text="Data plane (ASIC or software forwarding)" caption=null
  EVIDENCE page=15 block=sp20 kind=text text="FIB: longest\nprefix match\nlookup" caption=null
  EVIDENCE page=15 block=note!sp3 kind=note text="The original diagram showed a 1999 router: a hardware buffer per interface, a software buffer, the routing table, the ARP cache and a hold queue. The 2026 version separates control plane and data plane: the control plane (CPU) runs the routing protocols and builds the RIB (routing table); from it derives the FIB, the compact table the data plane (ASIC or optimized software) uses to forward at line rate. The adjacency table (ARP/ND) supplies ready-made data-link headers.\n\nStep by step: the frame arrives, the data-link header is removed, the IP packet is validated (checksum, TTL), the FIB is consulted by longest prefix, the TTL is decremented, a new data-link header is built and the frame is queued on the egress interface (where QoS policies act)." caption=null
=== node=n-encapsulation type=concept pageSpan={"docId":"tcpip-2026-pptx","from":18,"to":20}
ITEM q-tcpip-routing-2026-n-encapsulation-template-cidr-1 tier=template_generated stem=一个 IPv4 前缀 /24 包含多少个可用主机地址？ answerKey=254
  EVIDENCE page=18 block=sp9 kind=text text="Logical and hierarchical: network (prefix) + node (host)\nScope: unique across the whole internetwork (the Internet, when public)\nAssigned by the administrator, DHCP (IPv4/IPv6) or SLAAC (IPv6)\nExamples: 172.16.20.10/24 (IPv4), 2001:db8:20::10/64 (IPv6)" caption=null
=== node=n-distance-vector type=derivation pageSpan={"docId":"tcpip-2026-pptx","from":23,"to":35}
ITEM q-tcpip-routing-2026-n-distance-vector-template-cidr-1 tier=template_generated stem=一个 IPv4 前缀 /12 包含多少个可用主机地址？ answerKey=1048574
  EVIDENCE page=28 block=note!sp3 kind=note text="Rule: never advertise a route back out the interface you learned it from. In the three-routers-in-a-row example, router B learned 10.0 and 20.0 from A, so it does not advertise them back to A; it learned 40.0 from C, so it does not advertise it to C. R3 would therefore never tell R2 'A: 2', and the loop of the previous slide never forms.\n\nThe diagram shows what each router advertises in each direction with simple split horizon. Note that split horizon solves loops between two direct neighbors, but not loops with three or more routers in a ring; that is why it is combined with hold-down and triggered updates.\n\nAddresses updated to the private range 172.16.0.0/12 (RFC 1918); the original used 134.141.x.0, a block that belonged to Cabletron at the time." caption=null
```

**判定**：FAIL。四例枚举检查通过（输出 `enumeratedChecksPass:true`：人工题 `human_verified`、模板题 `template_generated`/`answerKey=62`/`tol=0.62`、AI 一致 `ai_dual_verified` 且 `verifyLeak` 全 false、AI 不一致 `itemCount=0`+`warnings` 含盲验不一致+`openSelfChecks` 全 `unscored`、批量 3 节点各 1 题且证据 3/3、L0 三路径 `allUnscored=true`、usage 三态与容差边界）；但 `templateFalsePositiveFree:false`，`templateFalsePositiveProbe` 中 `u-date` 节点产出 `q-upload-course-u-date-template-cidr-1`（IPv4 前缀 `/12`，与 `2026/12/21` 日期/`1/2` 分数无关），`stats.templateCount:1`、`llmCalls:0`、`degraded:false`，违反 AC6「普通上传课程也能获得有来源、通过准入的练习题」→ 本轮 AC6 判 FAIL（完整判定见 §三 AC6 失败）。真实样本输出显示 `n-encapsulation` 与 `n-distance-vector` 亦走模板，`inspect-gold-s9.log` 可见前者证据含 `172.16.20.10/24`、后者证据为含 `172.16.0.0/12` 的 note，说明模板对所有 `nodeType` 生效。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | PASS（退出码 0） | 共同基线完整输出归档于 `qa_reports/WEB-06-round1.md` §七 §7.1 与 `.tmp/qa-web06-agent08/verify.log`（退出码 `.tmp/qa-web06-agent08/verify.exit` = `VERIFY_EXIT=0`）；含 lint、typecheck、test（agent 16 文件 127 passed、web 17 文件 103 passed、api 18 文件 99 passed、根 14 文件 115 passed 等）、`check:boundaries` 88 文件 0 违规、`check:strict` 正向与反例全 PASS。 |
| `pnpm schema:check` | PASS（32/32 一致） | 完整输出归档于 `qa_reports/WEB-06-round1.md` §七 §7.2 与 `.tmp/qa-web06-agent08/schema-check.log`；本轮未改 Zod。 |
| 本 feature 的公开契约 | PASS | `packages/schema`、`apps/api` 无候选改动；`packages/agent/src/index.ts` 仅新增 `coverage.js`/`stages/s8-lecture.js`/`stages/s9-quiz.js` 导出；`package.json` 仅新增 `agent08:gold` 脚本；新增 3 个 prompt 文件；输出见 §7.1。 |
| 无密钥入库 | PASS | 密钥扫描 `packages/agent` + `scripts/agent08-gold.ts` 0 命中（`SECRET_SCAN_EXIT=1`）；`DASHSCOPE_API_KEY` 仅存在环境，未出现在源码/日志；见 §7.1。 |
| ADR-3 包边界 | PASS | `check:boundaries` 88 文件 0 违规（§七 verify）；`packages/agent` 使用 `node:crypto` 不在 ADR-3 限制的 `packages/{schema,engine,docparse}` 范围。 |
| 候选自带 AGENT-08 单测 | PASS | `packages/agent` 3 个测试文件 26 passed（命令见 §四 step 8；日志 `.tmp/qa-web06-agent08/agent08-unit.log`）。 |

### 7.1 本 feature 契约、导出与密钥扫描输出

```bash
cd H:/ExamGraph && git status --porcelain -- packages/schema apps/api && git diff -- package.json packages/agent/src/index.ts && ls -1 packages/agent/prompts/s8_v1.md packages/agent/prompts/s9_generate_v1.md packages/agent/prompts/s9_verify_v1.md && grep -rnE "(sk-[A-Za-z0-9]{16,}|DASHSCOPE_API_KEY[[:space:]]*=[[:space:]]*['\"]?[A-Za-z0-9])" packages/agent scripts/agent08-gold.ts; echo "SECRET_SCAN_EXIT=$?"
```

```text
=== candidate schema/API routes status ===
STATUS_EXIT=0
=== package.json diff ===
warning: in the working copy of 'package.json', LF will be replaced by CRLF the next time Git touches it
diff --git a/package.json b/package.json
index c57b3f8..6f873a1 100644
--- a/package.json
+++ b/package.json
@@ -44,7 +44,8 @@
     "agent04:gold": "tsx scripts/agent04-gold.ts",
     "agent06:gold": "tsx scripts/agent06-gold.ts",
     "media01:tts": "tsx scripts/media01-tts.ts",
-    "agent03:pair": "tsx scripts/agent03-pair.ts"
+    "agent03:pair": "tsx scripts/agent03-pair.ts",
+    "agent08:gold": "tsx scripts/agent08-gold.ts"
   },
   "devDependencies": {
     "@aws-sdk/client-s3": "3.1186.0",
=== packages/agent/src/index.ts diff ===
diff --git a/packages/agent/src/index.ts b/packages/agent/src/index.ts
index 1e3f44f..12aac9e 100644
--- a/packages/agent/src/index.ts
+++ b/packages/agent/src/index.ts
@@ -6,6 +6,7 @@ export * from './llm/provider.js';
 export * from './step.js';
 export * from './orchestrator.js';
 export * from './stages/common.js';
+export * from './coverage.js';
 export * from './stages/s2-skeleton.js';
 export * from './stages/s3-nodes.js';
 export * from './stages/s4-edges.js';
@@ -14,4 +15,6 @@ export * from './stages/s5-validate.js';
 export * from './stages/s6-signals.js';
 export * from './stages/s7-weights.js';
 export * from './stages/s7-assemble.js';
+export * from './stages/s8-lecture.js';
+export * from './stages/s9-quiz.js';
 export * from './stages/s12-settle.js';
=== new prompt files ===
packages/agent/prompts/s8_v1.md
packages/agent/prompts/s9_generate_v1.md
packages/agent/prompts/s9_verify_v1.md
=== secret scan (packages/agent + gold script) ===
SECRET_SCAN_EXIT=1
```

### 7.2 候选自带单测输出

```bash
cd H:/ExamGraph && pnpm --filter @examgraph/agent exec vitest run src/stages/s8-lecture.test.ts src/stages/s9-quiz.test.ts src/coverage.test.ts
```

```text

 RUN  v5.1.2 H:/ExamGraph/packages/agent


 Test Files  3 passed (3)
      Tests  26 passed (26)
   Start at  20:05:12
   Duration  491ms (import 65%, transform 25%, tests 9%, worker 2%)

```

## 八、规格疑问

- **D10 记录同步**：派工单注明「短源页的基数见 D10」，实现注释称 D10 降级形状于 2026-12-21 获负责人授权按建议执行（保留共享 `Lecture` schema 的 3–6 段/2–4 误区/3 自问；短源页按句/分句/词切分补足 3 段并逐段引用真实源块；段术语集合为空按未锚定），本轮据此验收通过。但 `docs/handoff.md` §十一「仍需负责人裁决」表的 D10 行尚未标注已裁决/同步，建议归档时补记；不影响本轮 AC 判定。
- **AC6 模板语境**：规格 §5.11 写「模板生成兜底…计算型节点优先走这条」，未明确非计算节点能否命中模板；本轮按 AC6「普通上传课程有来源」及实际日期/分数误触发判 FAIL，修复建议见 §五。

## 九、结论摘要（不超过 5 行）

AGENT-08 round 1 总判定 FAIL：AC1–AC5 全 PASS（主金标 50 节点 sourceCoverage 均值 0.8153 ≥0.75、244 段 0 缺证据、Markdown 清洗保留数学、两种模型失败降级可回查、定向重写达标段零 diff），批次附加检查全过。AC6 四例枚举/verify 不泄露/批量每节点题量/L0/容差均通过，但普通上传课程文本含 `2026/12/21`、`1/2` 时被裸正则误判并生成非来源语义的 IPv4 `/12` 模板题，违反 AC6「有来源」判据。修复 `packages/agent/src/stages/s9-quiz.ts` 模板匹配语境与 nodeType 守卫并补回归用例后，开 round 2 复验 AC6（及受影响的 S9 样本/全量门禁）。
