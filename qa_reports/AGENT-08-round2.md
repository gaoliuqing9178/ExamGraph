# 验收报告 · AGENT-08

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | AGENT-08 |
| feature_title | S8 生成与校验讲义；同一内容生成批次承接 §5.11 的 S9 客观题生成与校验。 |
| 轮次 | round 2 |
| **本期项目进展日期** | **2026-12-21 / T8** |
| 报告生成时间 | 2026-12-21 20:26 |
| 代码基线 | dev HEAD `b7025d4f10e139514785e47a0ba3088ca851d038` + 工作区候选变更；候选清单 `.tmp/workflow/baseline-web06-agent08-r2.sha256`（25 行：24 个文件 SHA-256 全部 OK、`apps/web/src/views/PlanView.vue` 为 DELETED；整表 SHA-256 `1357e17b3d9e157b9c371ce9e04b3794c33433242e91beb3f9295e8fe426865f`）。与 round 1 基线差异仅 `packages/agent/src/stages/s9-quiz.ts` 与 `packages/agent/src/stages/s9-quiz.test.ts`。验收方只写 `.tmp/qa-agent08-r2/` 临时脚本/日志与本报告，未修改任何候选源码、测试断言或规格。 |
| 验收方 | QA-AGENT08-R2（独立验收子代理，全新上下文，未参与实现） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 本轮真实模型实跑主金标 50 节点：独立重算 `meanSourceCoverage=0.8356666666666667`（≥0.75），分布 `{"lt_0_6":7,"from_0_6_to_0_75":7,"from_0_75_to_0_9":7,"ge_0_9":29}`，`schemaInvalid=0`、`reportedMismatch=0`（§六 AC1）。 |
| AC2 | PASS | 50 份讲义 251 段逐段回查源块，缺失合法 evidence 段数 `0`；9 个计算/推导型正常讲义 workedExample 合法计数均 ≥1；幽灵证据被过滤回填后缺失仍为 `0`（§六 AC2）。 |
| AC3 | PASS | Markdown 标题/列表/强调/代码/引用/链接/删除线均被清除，数学与术语 `OSPF/IS-IS/link-state/Dijkstra/x^2 + y^2 ≤ r^2/α ≤ β/∑/a*b/x_1/O(n log n)` 及标点保留；4 条纯正文 `unchanged=true`；经 `generateLecture` 清洗后 `anyMarkdown=false`；主金标 251 段 `markdownSections=0`（§六 AC3）。 |
| AC4 | PASS | 注入模型不可用（抛错/无客户端）、超预算（调用抛错/预置 budgetExhausted）均产出 `status='degraded'`、outline 4 段非空、逐段证据可回查且正文来自源块、`LectureSchema` 与 JSON 往返合法、学习页消费字段齐备；短源页按 D10 补足 3 段并逐段引用真实块（§六 AC4）。 |
| AC5 | PASS | 2 个未达标段触发定向重写时，重写请求只列 `id=s2`/`id=s3` 不含 `id=s1`；即使重写响应夹带 `s1` 篡改也被忽略，达标段前后 JSON `anchorDiff=""`；重写后 `status=verified`/`sourceCoverage=1`；仍不达标时 `degraded` 且总请求数保持 2（§六 AC5）。 |
| AC6 | PASS | 人工题/模板题/AI 盲验一致/不一致四例、verify 输入无答案与解析、批量 4 节点各 1 题、L0 三种缺题降级、usage 三态、默认容差均通过；日期/分数误触发回归 `templateFalsePositiveFree=true`（概念节点+模型走 AI、无模型走 L0、计算节点含日期/分数/关键词邻近均不出模板），模板正例 `/12` 与 `/26` 仍命中，开放自检均 `unscored`（§六 AC6）。 |

> 总判定规则（不可协商）：全部 AC 为 PASS 且附加检查全过 → `PASS`；任一 AC 为 FAIL → `FAIL`；因环境/依赖/外部服务不可用而无法执行 → `BLOCKED`。本轮 AC1–AC6 与批次附加检查全部 PASS，故总判定 `PASS`。

## 三、通过 / 失败原因

全部 AC 达成。AC1 真实模型实跑主金标 50 节点均值 0.8356666666666667 ≥ 0.75（分布 {"lt_0_6":7,"from_0_6_to_0_75":7,"from_0_75_to_0_9":7,"ge_0_9":29}）；AC2 50 份讲义 251 段缺失合法证据 0；AC3 主金标 251 段无 Markdown 且正文/公式保留；AC4 模型不可用与超预算均降级为可回查原文大纲；AC5 定向重写达标段 diff 为空；AC6 四例准入、盲验不泄露、批量每节点 1 题、L0 开放自检单列及日期/分数误触发回归全部通过。

## 四、复现步骤

> 环境：Windows 11 + Git Bash；Node v22.20.0；pnpm 11.1.3；Docker Desktop 已启动，`examgraph-postgres` 暴露 `localhost:15432`；`DASHSCOPE_API_KEY` 已在环境中设置（真实模型实跑用，脚本/日志不打印密钥）。所有命令工作目录 `H:/ExamGraph`，逐字可执行；验收脚本与日志均在 `.tmp/qa-agent08-r2/`，不修改候选源码/测试/规格。

```bash
cd H:/ExamGraph
pnpm install

# 0) 基线哈希核对、全量门禁（PG 集成门控）、schema 一致性
sha256sum -c .tmp/workflow/baseline-web06-agent08-r2.sha256
EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph' EXAMGRAPH_PG_TEST=1 pnpm verify > .tmp/qa-agent08-r2/verify.log 2>&1; echo "VERIFY_EXIT=$?"
pnpm schema:check > .tmp/qa-agent08-r2/schema-check.log 2>&1; echo "SCHEMA_CHECK_EXIT=$?"

# 1) AC1：主金标真实模型实跑（约 7.5 分钟，产出 .tmp/workflow/agent08/lectures.json 与 gold-report.json）并独立重算覆盖率
pnpm agent08:gold > .tmp/qa-agent08-r2/agent08-gold.log 2>&1; echo "GOLD_EXIT=$?"
mkdir -p .tmp/qa-agent08-r2/gold-run
cp .tmp/workflow/agent08/lectures.json .tmp/workflow/agent08/gold-report.json .tmp/qa-agent08-r2/gold-run/
pnpm exec tsx .tmp/qa-agent08-r2/ac1.ts > .tmp/qa-agent08-r2/ac1.log 2>&1; echo "AC1_EXIT=$?"

# 2) AC2：逐段合法证据回查 + workedExample + 幽灵证据过滤回填
pnpm exec tsx .tmp/qa-agent08-r2/ac2.ts > .tmp/qa-agent08-r2/ac2.log 2>&1; echo "AC2_EXIT=$?"

# 3) AC3：Markdown 清洗与术语/数学/标点保留
pnpm exec tsx .tmp/qa-agent08-r2/ac3.ts > .tmp/qa-agent08-r2/ac3.log 2>&1; echo "AC3_EXIT=$?"

# 4) AC4：模型不可用 / 超预算（抛错与 budgetExhausted）/ 短源页 D10 降级
pnpm exec tsx .tmp/qa-agent08-r2/ac4.ts > .tmp/qa-agent08-r2/ac4.log 2>&1; echo "AC4_EXIT=$?"

# 5) AC5：定向重写只改不达标段
pnpm exec tsx .tmp/qa-agent08-r2/ac5.ts > .tmp/qa-agent08-r2/ac5.log 2>&1; echo "AC5_EXIT=$?"

# 6) AC6：人工/模板/AI 一致/AI 不一致/verify 不泄露/批量每节点/L0/usage/容差 + 日期分数误触发回归
pnpm exec tsx .tmp/qa-agent08-r2/ac6.ts > .tmp/qa-agent08-r2/ac6.log 2>&1; echo "AC6_EXIT=$?"

# 7) AC6 附加真实模型 S9 样本与证据回查
pnpm agent08:gold --s9-only > .tmp/qa-agent08-r2/agent08-s9-real.log 2>&1; echo "S9_REAL_EXIT=$?"
pnpm exec tsx .tmp/qa-agent08-r2/s9-real-inspect.ts > .tmp/qa-agent08-r2/s9-real-inspect.log 2>&1; echo "INSPECT_EXIT=$?"

# 8) 候选自带 AGENT-08 单测（补充）
pnpm --filter @examgraph/agent exec vitest run src/stages/s8-lecture.test.ts src/stages/s9-quiz.test.ts src/coverage.test.ts > .tmp/qa-agent08-r2/agent08-unit.log 2>&1; echo "UNIT_EXIT=$?"
```

**复现稳定性**：AC2–AC6 的桩测与探针每次必现（确定性输入/桩响应）；AC6 日期/分数回归探针固定文本 `The exam is on 2026/12/21 and the score weight is 1/2.`、`IPv4 prefix schedule 2026/12/21 and score 1/2.`、`IPv4 prefix score 1/2.` 每次均不出模板题（`templateFalsePositiveFree=true`）。AC1 真实模型实跑有随机性：本轮 `meanSourceCoverage=0.8356666666666667`，round 1 验收为 0.8153333333333335，两轮均 ≥0.75；真实模型输出/覆盖率会随运行波动。本轮脚本退出码：AC1–AC6 均 0；`agent08:gold` 退出码 0；`--s9-only` 退出码 0；`pnpm verify` 退出码 0；`pnpm schema:check` 退出码 0；单测退出码 0。

**最小复现数据**：
- AC1/AC2/AC3 金标：`data/presets/tcpip-routing-2026/graph.json`（50 节点）+ `data/presets/tcpip-routing-2026/source/TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx`。
- AC2–AC6 最小源页/节点内联于 `.tmp/qa-agent08-r2/ac2.ts`–`ac6.ts`；AC6 回归输入为第 8 页 `p8.text = "The exam is on 2026/12/21 and the score weight is 1/2."`（概念节点与计算节点各测）、第 10 页关键词邻近日期、第 11 页关键词邻近分数。

## 五、解决方案

**无需修复（本轮验收通过）**
- 改动文件：无。
- 后续动作：由父 Agent 按流程归档本报告、更新 `qa_reports/INDEX.md` 与 `feature_list.json` 状态，并按 feature 提交；保留 `.tmp/qa-agent08-r2/` 脚本与日志作为本轮复跑材料。
- 回归风险：本轮无阻塞风险。若后续修改 `packages/agent/src/stages/s9-quiz.ts` 的模板语境/nodeType 守卫、`packages/agent/src/stages/s8-lecture.ts` 的降级/定向重写逻辑或 `packages/agent/src/coverage.ts` 的覆盖率/清洗逻辑，需复跑 AC1–AC6（重点 AC4/AC5/AC6）与全量 `pnpm verify`、`pnpm schema:check`。
- **验收复跑清单**：本报告 §六 AC1–AC6 与 §七 全量门禁。

## 六、证据附录

### AC1

**执行命令**

```bash
cd H:/ExamGraph && pnpm agent08:gold
```

**真实输出**

```text
$ tsx scripts/agent08-gold.ts
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=8646 outChars=4134
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=9274 outChars=4280
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=9974 outChars=4350
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=9724 outChars=2064
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10675 outChars=2025
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=13079 outChars=2974
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10532 outChars=5406
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10894 outChars=2377
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10695 outChars=5154
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=9357 outChars=3997
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=16684 outChars=4383
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=12270 outChars=2332
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=22002 outChars=4802
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=8074 outChars=3128
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=13562 outChars=2600
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=13492 outChars=5194
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=6078 outChars=2398
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=8123 outChars=3680
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=14611 outChars=5651
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=13779 outChars=4337
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=9486 outChars=4768
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=9937 outChars=4069
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=8437 outChars=2076
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=12954 outChars=4895
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=8486 outChars=1873
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10628 outChars=4019
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10987 outChars=2992
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=13140 outChars=5841
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=8523 outChars=4087
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=12218 outChars=5337
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=24425 outChars=5372
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=8751 outChars=3988
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=14856 outChars=4289
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=19100 outChars=3215
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=6980 outChars=2076
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=16800 outChars=6178
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=6766 outChars=1593
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=7663 outChars=2187
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=9000 outChars=2450
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=6959 outChars=1610
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=14682 outChars=5919
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=11000 outChars=1805
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=8590 outChars=2943
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=9741 outChars=3556
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=11744 outChars=2326
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=12429 outChars=2293
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=3795 outChars=1125
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=3849 outChars=849
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10256 outChars=3822
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=16252 outChars=3907
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=9150 outChars=3353
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=9131 outChars=4130
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=8258 outChars=1900
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=9707 outChars=3631
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=9753 outChars=3965
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=14794 outChars=3808
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10667 outChars=4619
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=9570 outChars=1964
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10333 outChars=4783
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=14684 outChars=5661
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=13054 outChars=2445
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=13034 outChars=2967
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=9933 outChars=4727
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=9742 outChars=2176
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10153 outChars=1744
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=15045 outChars=4032
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=13431 outChars=2876
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10534 outChars=4688
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=13907 outChars=5595
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=12700 outChars=5669
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10754 outChars=3890
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=12920 outChars=5441
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=9468 outChars=3901
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=11965 outChars=3071
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=15604 outChars=5803
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=8720 outChars=1962
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=9552 outChars=2225
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=9172 outChars=2153
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=12837 outChars=5497
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10617 outChars=2457
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=9988 outChars=4173
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=13689 outChars=3995
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=11027 outChars=4379
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=7878 outChars=2974
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=11378 outChars=2607
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=14211 outChars=3317
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=11096 outChars=4645
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10554 outChars=3454
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=9986 outChars=2345
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=13108 outChars=5287
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=8436 outChars=1774
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=11636 outChars=3366
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=13027 outChars=5254
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=11937 outChars=4620
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=12052 outChars=3855
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10096 outChars=2303
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=12606 outChars=5442
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10731 outChars=2126
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10641 outChars=2180
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10354 outChars=2663
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=15819 outChars=5830
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=12437 outChars=2372
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=12326 outChars=2645
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=16080 outChars=6104
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=13824 outChars=5791
{
  "ac1": {
    "threshold": 0.75,
    "meanSourceCoverage": 0.8356666666666667,
    "distribution": {
      "lt_0_6": 7,
      "from_0_6_to_0_75": 7,
      "from_0_75_to_0_9": 7,
      "ge_0_9": 29
    },
    "min": 0.3333333333333333,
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
      "verified": 36,
      "degraded": 14,
      "draft": 0
    },
    "usedRewriteCount": 1,
    "rewrittenSectionCount": 3,
    "evidenceFilledCount": 0,
    "calcDerivationWorkedExampleRequired": 9,
    "workedExampleFailures": []
  },
  "schemaFailures": [],
  "batchStats": {
    "nodeCount": 50,
    "verified": 36,
    "degraded": 14,
    "llmCalls": 51,
    "meanSourceCoverage": 0.8356666666666667
  },
  "usage": {
    "course": 773546,
    "job": 773546,
    "step": 0,
    "warning": false,
    "blocked": false
  },
  "elapsedMs": 408230.8,
  "reportPath": "H:\\ExamGraph\\.tmp\\workflow\\agent08\\gold-report.json",
  "lecturesPath": "H:\\ExamGraph\\.tmp\\workflow\\agent08\\lectures.json"
}
```

（命令退出码：`.tmp/qa-agent08-r2/agent08-gold.exit` = `GOLD_EXIT=0`；产物已复制到 `.tmp/qa-agent08-r2/gold-run/`。）

**执行命令（独立重算 sourceCoverage 与报告值比对）**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/qa-agent08-r2/ac1.ts
```

**真实输出**

```text
{"check":"agent08_r2_ac1_gold_source_coverage_mean_ge_0_75","pass":true,"lectureCount":50,"schemaInvalid":0,"reportedMismatch":0,"meanSourceCoverage":0.8356666666666667,"distribution":{"lt_0_6":7,"from_0_6_to_0_75":7,"from_0_75_to_0_9":7,"ge_0_9":29},"quantiles":{"min":0.3333333333333333,"p25":0.6666666666666666,"median":1,"p75":1,"max":1},"statusCounts":{"verified":36,"degraded":14,"draft":0},"perNode":[{"nodeId":"n-internetwork","reported":1,"recomputed":1,"anchored":5,"total":5,"unanchored":[]},{"nodeId":"n-l2-switch","reported":0.5,"recomputed":0.5,"anchored":3,"total":6,"unanchored":[{"id":"s2","terms":[],"hits":[],"ratio":0},{"id":"s3","terms":[],"hits":[],"ratio":0},{"id":"s5","terms":[],"hits":[],"ratio":0}]},{"nodeId":"n-router","reported":0.5,"recomputed":0.5,"anchored":3,"total":6,"unanchored":[{"id":"s3","terms":[],"hits":[],"ratio":0},{"id":"s4","terms":[],"hits":[],"ratio":0},{"id":"s5","terms":[],"hits":[],"ratio":0}]},{"nodeId":"n-encapsulation","reported":0.6,"recomputed":0.6,"anchored":3,"total":5,"unanchored":[{"id":"s2","terms":[],"hits":[],"ratio":0},{"id":"s3","terms":[],"hits":[],"ratio":0}]},{"nodeId":"n-distance-vector","reported":0.6,"recomputed":0.6,"anchored":3,"total":5,"unanchored":[{"id":"s1","terms":[],"hits":[],"ratio":0},{"id":"s4","terms":[],"hits":[],"ratio":0}]},{"nodeId":"n-link-state","reported":1,"recomputed":1,"anchored":5,"total":5,"unanchored":[]},{"nodeId":"n-autonomous-system","reported":1,"recomputed":1,"anchored":4,"total":4,"unanchored":[]},{"nodeId":"n-tcpip-stack","reported":0.8333333333333334,"recomputed":0.8333333333333334,"anchored":5,"total":6,"unanchored":[{"id":"s3","terms":[],"hits":[],"ratio":0}]},{"nodeId":"n-ipv4-header","reported":1,"recomputed":1,"anchored":5,"total":5,"unanchored":[]},{"nodeId":"n-protocol-port","reported":1,"recomputed":1,"anchored":6,"total":6,"unanchored":[]},{"nodeId":"n-demux","reported":1,"recomputed":1,"anchored":3,"total":3,"unanchored":[]},{"nodeId":"n-ipv4-address","reported":1,"recomputed":1,"anchored":4,"total":4,"unanchored":[]},{"nodeId":"n-subnet-mask","reported":1,"recomputed":1,"anchored":5,"total":5,"unanchored":[]},{"nodeId":"n-vlsm","reported":0.6,"recomputed":0.6,"anchored":3,"total":5,"unanchored":[{"id":"s2","terms":[],"hits":[],"ratio":0},{"id":"s3","terms":[],"hits":[],"ratio":0}]},{"nodeId":"n-route-determine","reported":1,"recomputed":1,"anchored":4,"total":4,"unanchored":[]},{"nodeId":"n-next-hop","reported":0.75,"recomputed":0.75,"anchored":3,"total":4,"unanchored":[{"id":"s3","terms":[],"hits":[],"ratio":0}]},{"nodeId":"n-arp","reported":1,"recomputed":1,"anchored":5,"total":5,"unanchored":[]},{"nodeId":"n-proxy-arp","reported":1,"recomputed":1,"anchored":5,"total":5,"unanchored":[]},{"nodeId":"n-gratuitous-arp","reported":1,"recomputed":1,"anchored":4,"total":4,"unanchored":[]},{"nodeId":"n-arp-security","reported":1,"recomputed":1,"anchored":4,"total":4,"unanchored":[]},{"nodeId":"n-topology","reported":0.3333333333333333,"recomputed":0.3333333333333333,"anchored":2,"total":6,"unanchored":[{"id":"s2","terms":[],"hits":[],"ratio":0},{"id":"s3","terms":[],"hits":[],"ratio":0},{"id":"s4","terms":[],"hits":[],"ratio":0},{"id":"s5","terms":[],"hits":[],"ratio":0}]},{"nodeId":"n-six-steps","reported":0.5,"recomputed":0.5,"anchored":3,"total":6,"unanchored":[{"id":"s2","terms":["RIB"],"hits":[],"ratio":0},{"id":"s4","terms":[],"hits":[],"ratio":0},{"id":"s6","terms":["demultiplexing"],"hits":[],"ratio":0}]},{"nodeId":"n-step1","reported":1,"recomputed":1,"anchored":4,"total":4,"unanchored":[]},{"nodeId":"n-step2-3","reported":1,"recomputed":1,"anchored":5,"total":5,"unanchored":[]},{"nodeId":"n-step4-6","reported":1,"recomputed":1,"anchored":5,"total":5,"unanchored":[]},{"nodeId":"n-dns","reported":0.6666666666666666,"recomputed":0.6666666666666666,"anchored":4,"total":6,"unanchored":[{"id":"s2","terms":[],"hits":[],"ratio":0},{"id":"s3","terms":[],"hits":[],"ratio":0}]},{"nodeId":"n-rip","reported":0.8333333333333334,"recomputed":0.8333333333333334,"anchored":5,"total":6,"unanchored":[{"id":"s3","terms":[],"hits":[],"ratio":0}]},{"nodeId":"n-admin-distance","reported":1,"recomputed":1,"anchored":4,"total":4,"unanchored":[]},{"nodeId":"n-eigrp","reported":1,"recomputed":1,"anchored":5,"total":5,"unanchored":[]},{"nodeId":"n-ecmp","reported":0.6666666666666666,"recomputed":0.6666666666666666,"anchored":4,"total":6,"unanchored":[{"id":"s4","terms":[],"hits":[],"ratio":0},{"id":"s5","terms":[],"hits":[],"ratio":0}]},{"nodeId":"n-redistribution","reported":0.75,"recomputed":0.75,"anchored":3,"total":4,"unanchored":[{"id":"s3","terms":[],"hits":[],"ratio":0}]},{"nodeId":"n-ospf-overview","reported":1,"recomputed":1,"anchored":5,"total":5,"unanchored":[]},{"nodeId":"n-ospf-neighbor","reported":1,"recomputed":1,"anchored":5,"total":5,"unanchored":[]},{"nodeId":"n-bgp","reported":1,"recomputed":1,"anchored":5,"total":5,"unanchored":[]},{"nodeId":"n-acl","reported":1,"recomputed":1,"anchored":4,"total":4,"unanchored":[]},{"nodeId":"n-dhcp-relay","reported":0.3333333333333333,"recomputed":0.3333333333333333,"anchored":2,"total":6,"unanchored":[{"id":"s2","terms":[],"hits":[],"ratio":0},{"id":"s3","terms":[],"hits":[],"ratio":0},{"id":"s4","terms":[],"hits":[],"ratio":0},{"id":"s5","terms":[],"hits":[],"ratio":0}]},{"nodeId":"n-secondary-address","reported":0.3333333333333333,"recomputed":0.3333333333333333,"anchored":2,"total":6,"unanchored":[{"id":"s2","terms":[],"hits":[],"ratio":0},{"id":"s3","terms":[],"hits":[],"ratio":0},{"id":"s4","terms":[],"hits":[],"ratio":0},{"id":"s5","terms":[],"hits":[],"ratio":0}]},{"nodeId":"n-unnumbered","reported":1,"recomputed":1,"anchored":6,"total":6,"unanchored":[]},{"nodeId":"n-ipv6-motivation","reported":1,"recomputed":1,"anchored":4,"total":4,"unanchored":[]},{"nodeId":"n-ipv6-header","reported":0.6,"recomputed":0.6,"anchored":3,"total":5,"unanchored":[{"id":"s4","terms":[],"hits":[],"ratio":0},{"id":"s5","terms":[],"hits":[],"ratio":0}]},{"nodeId":"n-ipv6-addressing","reported":1,"recomputed":1,"anchored":5,"total":5,"unanchored":[]},{"nodeId":"n-ipv6-nd","reported":0.8,"recomputed":0.8,"anchored":4,"total":5,"unanchored":[{"id":"s5","terms":[],"hits":[],"ratio":0}]},{"nodeId":"n-ipv6-routing","reported":1,"recomputed":1,"anchored":5,"total":5,"unanchored":[]},{"nodeId":"n-ipv6-transition","reported":0.6666666666666666,"recomputed":0.6666666666666666,"anchored":4,"total":6,"unanchored":[{"id":"s3","terms":[],"hits":[],"ratio":0},{"id":"s5","terms":[],"hits":[],"ratio":0}]},{"nodeId":"n-multicast-basics","reported":1,"recomputed":1,"anchored":5,"total":5,"unanchored":[]},{"nodeId":"n-igmp-mld","reported":0.3333333333333333,"recomputed":0.3333333333333333,"anchored":2,"total":6,"unanchored":[{"id":"s2","terms":[],"hits":[],"ratio":0},{"id":"s3","terms":[],"hits":[],"ratio":0},{"id":"s4","terms":[],"hits":[],"ratio":0},{"id":"s5","terms":[],"hits":[],"ratio":0}]},{"nodeId":"n-multicast-routing","reported":1,"recomputed":1,"anchored":5,"total":5,"unanchored":[]},{"nodeId":"n-rsvp","reported":0.75,"recomputed":0.75,"anchored":3,"total":4,"unanchored":[{"id":"s2","terms":[],"hits":[],"ratio":0}]},{"nodeId":"n-mpls","reported":0.8333333333333334,"recomputed":0.8333333333333334,"anchored":5,"total":6,"unanchored":[{"id":"s5","terms":[],"hits":[],"ratio":0}]},{"nodeId":"n-vrrp","reported":1,"recomputed":1,"anchored":5,"total":5,"unanchored":[]}]}
```

**判定**：PASS。输出 `pass:true`、`lectureCount:50`、`schemaInvalid:0`、`reportedMismatch:0`、`meanSourceCoverage:0.8356666666666667 ≥ 0.75`，分布 `{"lt_0_6":7,"from_0_6_to_0_75":7,"from_0_75_to_0_9":7,"ge_0_9":29}`，逐节点重算一致。

### AC2

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/qa-agent08-r2/ac2.ts
```

**真实输出**

```text
{"check":"agent08_r2_ac2_every_section_legal_evidence","pass":true,"gold":{"lectureCount":50,"sectionTotal":251,"missingEvidenceSections":0,"schemaInvalid":0,"badSections":[],"calcDerivationTotal":9,"calcDerivationMissingWorkedExample":0,"calcDerivationBadEvidence":0,"calcWorkedExampleDetails":[{"nodeId":"n-distance-vector","present":true,"legalEvidenceCount":2,"steps":6},{"nodeId":"n-link-state","present":true,"legalEvidenceCount":2,"steps":5},{"nodeId":"n-ipv4-header","present":true,"legalEvidenceCount":1,"steps":3},{"nodeId":"n-subnet-mask","present":true,"legalEvidenceCount":1,"steps":4},{"nodeId":"n-vlsm","present":true,"legalEvidenceCount":1,"steps":6},{"nodeId":"n-route-determine","present":true,"legalEvidenceCount":1,"steps":5},{"nodeId":"n-eigrp","present":true,"legalEvidenceCount":1,"steps":5},{"nodeId":"n-ipv6-header","present":true,"legalEvidenceCount":2,"steps":4},{"nodeId":"n-multicast-routing","present":true,"legalEvidenceCount":1,"steps":5}]},"ghost":{"requests":1,"outline":[{"id":"s1","evidence":[{"docId":"d1","page":1,"blocks":["b1","b2"]}]},{"id":"s2","evidence":[{"docId":"d1","page":1,"blocks":["b2"]}]},{"id":"s3","evidence":[{"docId":"d1","page":1,"blocks":["b3"]}]}],"missingEvidenceSections":0,"warnings":["S8: 段落 s1 证据缺失或非法，已回填原页真实块以保留依据"],"schemaValid":true}}
```

**判定**：PASS。输出 `pass:true`、`gold.sectionTotal:251`、`gold.missingEvidenceSections:0`、`gold.schemaInvalid:0`；9 个计算/推导型正常讲义 `workedExample` 均存在且合法证据 ≥1（`calcDerivationMissingWorkedExample:0`、`calcDerivationBadEvidence:0`）；幽灵证据 `ghost.missingEvidenceSections:0` 并回填真实源块。

### AC3

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/qa-agent08-r2/ac3.ts
```

**真实输出**

```text
{"check":"agent08_r2_ac3_speakable_plain_text_terms_math_punctuation","pass":true,"sample":{"inputHasMarkdown":true,"outputHasMarkdown":false,"sanitized":"路由协议概览 OSPF 与 IS-IS 都属于 link-state 协议 使用 距离矢量 Dijkstra 计算最短路径；复杂度 O(n log n) 注意：x^2 + y^2 ≤ r^2，α ≤ β，∑ 从 1 到 n a*b 与 x_1、distance-vector 保持原样 参考 RFC 2328 与 拓扑图","noHeading":true,"noListMarker":true,"noBoldItalic":true,"noBacktick":true,"noFence":true,"noBlockquote":true,"noLink":true,"noStrike":true,"keepsOSPF":true,"keepsISIS":true,"keepsLinkState":true,"keepsDijkstra":true,"keepsMath":true,"keepsAlphaBeta":true,"keepsSum":true,"keepsAsterisk":true,"keepsSubscript":true,"keepsHyphenTerm":true,"keepsBigO":true,"keepsPunctuation":true},"plainChecks":[{"text":"若 f(x) = x² + 1，则 f(2) = 5，且 α ≤ β；O(n log n) 复杂度。","hasMarkdown":false,"unchanged":true,"sanitized":"若 f(x) = x² + 1，则 f(2) = 5，且 α ≤ β；O(n log n) 复杂度。"},{"text":"OSPF cost = 10^8 / bandwidth，带宽越大 cost 越小。","hasMarkdown":false,"unchanged":true,"sanitized":"OSPF cost = 10^8 / bandwidth，带宽越大 cost 越小。"},{"text":"变量 x_1、x_2 满足 y = kx + b（k ≠ 0），比值 3/4 = 0.75。","hasMarkdown":false,"unchanged":true,"sanitized":"变量 x_1、x_2 满足 y = kx + b（k ≠ 0），比值 3/4 = 0.75。"},{"text":"link-state 与 distance-vector 协议; 端口 179, 掩码 /24。","hasMarkdown":false,"unchanged":true,"sanitized":"link-state 与 distance-vector 协议; 端口 179, 掩码 /24。"}],"viaLecture":{"tldr":"OSPF 是链路状态协议。","tldrHasMd":false,"bodies":[{"id":"s1","title":"基础","body":"核心 OSPF 通过 LSA 泛洪；Dijkstra 建树。 引用行：a*b 与 x_1 保留。","hasMdBody":false,"hasMdTitle":false},{"id":"s2","title":"成本","body":"cost = 10^8 / bandwidth，故 α ≤ β、O(n)、a*b 保持。","hasMdBody":false,"hasMdTitle":false},{"id":"s3","title":"区域","body":"每个区域通过 area border router 连接 backbone area。","hasMdBody":false,"hasMdTitle":false}],"pitfalls":["不要把 OSPF 当距离矢量协议。","cost 与 bandwidth 成反比。"],"pitfallsHasMd":false,"memoryHook":"Flood LSAs, run Dijkstra","memoryHookHasMd":false,"anyMarkdown":false},"gold":{"lectures":50,"sections":251,"markdownSections":0,"emptyBodies":0,"bad":[]}}
```

**判定**：PASS。输出 `pass:true`；混合 Markdown 样例清洗后 `outputHasMarkdown:false`，标题/列表/强调/代码/引用/链接/删除线清除标志为 true，`OSPF/IS-IS/link-state/Dijkstra/x^2 + y^2 ≤ r^2/α ≤ β/∑/a*b/x_1/distance-vector/O(n log n)` 与标点保留；4 条普通正文 `hasMarkdown=false, unchanged=true`；`viaLecture.anyMarkdown:false`；主金标 `gold.sections:251, markdownSections:0, emptyBodies:0`。

### AC4

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/qa-agent08-r2/ac4.ts
```

**真实输出**

```text
{"check":"agent08_r2_ac4_degraded_outline_evidence_and_consumer_shape","pass":true,"modelUnavailable":{"label":"model_unavailable","pass":true,"status":"degraded","degraded":true,"degradedReason":"LLM_UPSTREAM_ERROR","llmCalls":1,"outlineLength":4,"sectionBodies":["OSPF is a link-state routing protocol. Link-state routers flood LSAs and run Dijkstra to build the shortest-path tree.","The OSPF cost metric is 10^8 / bandwidth, so faster links have lower cost.","Exam tip: remember LSAs and Dijkstra for OSPF.","Each area connects to the backbone area 0 through an area border router (ABR)."],"sectionEvidenceLegalCounts":[1,1,1,1],"sectionResolved":[[{"page":1,"blocks":["b1"],"resolvedText":["OSPF is a link-state routing protocol. Link-state routers flood LSAs and run Dijkstra to build the shortest-path tree."]}],[{"page":1,"blocks":["b2"],"resolvedText":["The OSPF cost metric is 10^8 / bandwidth, so faster links have lower cost."]}],[{"page":1,"blocks":["b3"],"resolvedText":["Exam tip: remember LSAs and Dijkstra for OSPF."]}],[{"page":2,"blocks":["b4"],"resolvedText":["Each area connects to the backbone area 0 through an area border router (ABR)."]}]],"bodyInSource":[true,true,true,true],"schemaValid":true,"jsonRoundTripValid":true,"pitfalls":2,"selfCheck":3,"workedExamplePresent":false,"workedExampleLegalEvidence":0,"warnings":["S8: LLM_UPSTREAM_ERROR，已降级为原文大纲（status=degraded）"],"consumerFields":{"nodeId":true,"contentHash":true,"tldr":true,"outline":true,"pitfalls":true,"selfCheck":true,"sourceCoverage":true,"status":true}},"noClient":{"label":"model_unavailable_no_client","pass":true,"status":"degraded","degraded":true,"degradedReason":"MODEL_UNAVAILABLE","llmCalls":0,"outlineLength":4,"sectionBodies":["OSPF is a link-state routing protocol. Link-state routers flood LSAs and run Dijkstra to build the shortest-path tree.","The OSPF cost metric is 10^8 / bandwidth, so faster links have lower cost.","Exam tip: remember LSAs and Dijkstra for OSPF.","Each area connects to the backbone area 0 through an area border router (ABR)."],"sectionEvidenceLegalCounts":[1,1,1,1],"sectionResolved":[[{"page":1,"blocks":["b1"],"resolvedText":["OSPF is a link-state routing protocol. Link-state routers flood LSAs and run Dijkstra to build the shortest-path tree."]}],[{"page":1,"blocks":["b2"],"resolvedText":["The OSPF cost metric is 10^8 / bandwidth, so faster links have lower cost."]}],[{"page":1,"blocks":["b3"],"resolvedText":["Exam tip: remember LSAs and Dijkstra for OSPF."]}],[{"page":2,"blocks":["b4"],"resolvedText":["Each area connects to the backbone area 0 through an area border router (ABR)."]}]],"bodyInSource":[true,true,true,true],"schemaValid":true,"jsonRoundTripValid":true,"pitfalls":2,"selfCheck":3,"workedExamplePresent":false,"workedExampleLegalEvidence":0,"warnings":["S8: MODEL_UNAVAILABLE，已降级为原文大纲（status=degraded）"],"consumerFields":{"nodeId":true,"contentHash":true,"tldr":true,"outline":true,"pitfalls":true,"selfCheck":true,"sourceCoverage":true,"status":true}},"budgetThrown":{"label":"budget_exceeded_call","pass":true,"status":"degraded","degraded":true,"degradedReason":"TOKEN_BUDGET_EXCEEDED","llmCalls":1,"outlineLength":4,"sectionBodies":["OSPF is a link-state routing protocol. Link-state routers flood LSAs and run Dijkstra to build the shortest-path tree.","The OSPF cost metric is 10^8 / bandwidth, so faster links have lower cost.","Exam tip: remember LSAs and Dijkstra for OSPF.","Each area connects to the backbone area 0 through an area border router (ABR)."],"sectionEvidenceLegalCounts":[1,1,1,1],"sectionResolved":[[{"page":1,"blocks":["b1"],"resolvedText":["OSPF is a link-state routing protocol. Link-state routers flood LSAs and run Dijkstra to build the shortest-path tree."]}],[{"page":1,"blocks":["b2"],"resolvedText":["The OSPF cost metric is 10^8 / bandwidth, so faster links have lower cost."]}],[{"page":1,"blocks":["b3"],"resolvedText":["Exam tip: remember LSAs and Dijkstra for OSPF."]}],[{"page":2,"blocks":["b4"],"resolvedText":["Each area connects to the backbone area 0 through an area border router (ABR)."]}]],"bodyInSource":[true,true,true,true],"schemaValid":true,"jsonRoundTripValid":true,"pitfalls":2,"selfCheck":3,"workedExamplePresent":false,"workedExampleLegalEvidence":0,"warnings":["S8: TOKEN_BUDGET_EXCEEDED，已降级为原文大纲（status=degraded）"],"consumerFields":{"nodeId":true,"contentHash":true,"tldr":true,"outline":true,"pitfalls":true,"selfCheck":true,"sourceCoverage":true,"status":true}},"budgetPre":{"label":"budget_exhausted_flag","pass":true,"status":"degraded","degraded":true,"degradedReason":"TOKEN_BUDGET_EXCEEDED","llmCalls":0,"outlineLength":4,"sectionBodies":["OSPF is a link-state routing protocol. Link-state routers flood LSAs and run Dijkstra to build the shortest-path tree.","The OSPF cost metric is 10^8 / bandwidth, so faster links have lower cost.","Exam tip: remember LSAs and Dijkstra for OSPF.","Each area connects to the backbone area 0 through an area border router (ABR)."],"sectionEvidenceLegalCounts":[1,1,1,1],"sectionResolved":[[{"page":1,"blocks":["b1"],"resolvedText":["OSPF is a link-state routing protocol. Link-state routers flood LSAs and run Dijkstra to build the shortest-path tree."]}],[{"page":1,"blocks":["b2"],"resolvedText":["The OSPF cost metric is 10^8 / bandwidth, so faster links have lower cost."]}],[{"page":1,"blocks":["b3"],"resolvedText":["Exam tip: remember LSAs and Dijkstra for OSPF."]}],[{"page":2,"blocks":["b4"],"resolvedText":["Each area connects to the backbone area 0 through an area border router (ABR)."]}]],"bodyInSource":[true,true,true,true],"schemaValid":true,"jsonRoundTripValid":true,"pitfalls":2,"selfCheck":3,"workedExamplePresent":false,"workedExampleLegalEvidence":0,"warnings":["S8: TOKEN_BUDGET_EXCEEDED，已降级为原文大纲（status=degraded）"],"consumerFields":{"nodeId":true,"contentHash":true,"tldr":true,"outline":true,"pitfalls":true,"selfCheck":true,"sourceCoverage":true,"status":true},"preCalls":0},"shortSourcePageD10":{"label":"short_source_page_single_sentence_D10","pass":true,"status":"degraded","degraded":true,"degradedReason":"TOKEN_BUDGET_EXCEEDED","llmCalls":1,"outlineLength":3,"sectionBodies":["BGP","peers use","TCP port 179."],"sectionEvidenceLegalCounts":[1,1,1],"sectionResolved":[[{"page":1,"blocks":["only"],"resolvedText":["BGP peers use TCP port 179."]}],[{"page":1,"blocks":["only"],"resolvedText":["BGP peers use TCP port 179."]}],[{"page":1,"blocks":["only"],"resolvedText":["BGP peers use TCP port 179."]}]],"bodyInSource":[true,true,true],"schemaValid":true,"jsonRoundTripValid":true,"pitfalls":2,"selfCheck":3,"workedExamplePresent":false,"workedExampleLegalEvidence":0,"warnings":["S8: TOKEN_BUDGET_EXCEEDED，已降级为原文大纲（status=degraded）"],"consumerFields":{"nodeId":true,"contentHash":true,"tldr":true,"outline":true,"pitfalls":true,"selfCheck":true,"sourceCoverage":true,"status":true}},"shortSourcePageMultiSentenceD10":{"label":"short_source_page_multi_sentence_D10","pass":true,"status":"degraded","degraded":true,"degradedReason":"LLM_UPSTREAM_ERROR","llmCalls":1,"outlineLength":3,"sectionBodies":["BGP peers exchange routes.","They use TCP port 179.","The session is eBGP or iBGP."],"sectionEvidenceLegalCounts":[1,1,1],"sectionResolved":[[{"page":1,"blocks":["only"],"resolvedText":["BGP peers exchange routes. They use TCP port 179. The session is eBGP or iBGP."]}],[{"page":1,"blocks":["only"],"resolvedText":["BGP peers exchange routes. They use TCP port 179. The session is eBGP or iBGP."]}],[{"page":1,"blocks":["only"],"resolvedText":["BGP peers exchange routes. They use TCP port 179. The session is eBGP or iBGP."]}]],"bodyInSource":[true,true,true],"schemaValid":true,"jsonRoundTripValid":true,"pitfalls":2,"selfCheck":3,"workedExamplePresent":false,"workedExampleLegalEvidence":0,"warnings":["S8: LLM_UPSTREAM_ERROR，已降级为原文大纲（status=degraded）"],"consumerFields":{"nodeId":true,"contentHash":true,"tldr":true,"outline":true,"pitfalls":true,"selfCheck":true,"sourceCoverage":true,"status":true}},"note":"consumer shape checked against packages/schema LectureSchema + web lecture store fields (nodeId/contentHash/tldr/outline/pitfalls/selfCheck/sourceCoverage/status)."}
```

**判定**：PASS。输出 `pass:true`；`modelUnavailable`、`noClient`、`budgetThrown`、`budgetPre`（`preCalls:0`）均 `status:"degraded"`、`outlineLength:4`、`sectionEvidenceLegalCounts:[1,1,1,1]`、`bodyInSource:[true,true,true,true]`、`schemaValid:true`、`jsonRoundTripValid:true`、`consumerFields` 全 true；短源页单句/多句均 `outlineLength:3`、`sectionEvidenceLegalCounts:[1,1,1]`、`bodyInSource:[true,true,true]` 且 `sectionResolved` 回查原块文本。

### AC5

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/qa-agent08-r2/ac5.ts
```

**真实输出**

```text
{"check":"agent08_r2_ac5_targeted_rewrite_keeps_anchored_sections_unchanged","pass":true,"anchorBefore":{"id":"s1","title":"Link-state basics","body":"OSPF floods LSAs and runs Dijkstra on the link-state database.","formula":"cost = 10^8 / bandwidth","speech":"代价等于十的八次方除以带宽","evidence":[{"docId":"d1","page":1,"blocks":["b1"]}]},"anchorAfter":{"id":"s1","title":"Link-state basics","body":"OSPF floods LSAs and runs Dijkstra on the link-state database.","formula":"cost = 10^8 / bandwidth","speech":"代价等于十的八次方除以带宽","evidence":[{"docId":"d1","page":1,"blocks":["b1"]}]},"anchorDiff":"","rewrittenSectionIds":["s2","s3"],"success":{"requests":[{"tier":"reasoning","stepKey":"S8:n-ospf-r2"},{"tier":"reasoning","stepKey":"S8:n-ospf-r2:rewrite"}],"rewriteUser":"课程：当前课程\n节点：n-ospf-r2 OSPF link-state routing\n节点类型：concept；难度：3\n节点摘要：OSPF floods LSAs and runs Dijkstra.\n节点术语：OSPF；LSA；Dijkstra；link-state；area border router；backbone area\n先修摘要（读者已知）：无\n全课程术语表（优先沿用）：OSPF；LSA；Dijkstra；link-state；area border router；backbone area\n\n原页块（只能引用以下 page 与 block，不要引用其他页或块）：\n[doc=d1 page=1 block=b1 kind=text]\nOSPF is a link-state routing protocol. Link-state routers flood LSAs and run Dijkstra.\n\n[doc=d1 page=1 block=b2 kind=text]\nThe OSPF cost metric is 10^8 / bandwidth.\n\n[doc=d1 page=1 block=b3 kind=text]\nEach area connects to the backbone area through an area border router.\n\n第 2 轮定向重写：只重写下列未达标段落，不得改动其他段落。请只输出 JSON：\n{\"sections\":[{\"id\":\"原 id\",\"title\":\"...\",\"body\":\"...\",\"formula\":\"...\",\"speech\":\"...\",\"evidence\":[{\"page\":1,\"blocks\":[\"b1\"]}]}]}\n每个 section 必须保留原 id，body 为纯文本（不要 Markdown），evidence 只能引用上面原页块中的 page+blocks。\n未达标段：\n- id=s2 标题=Unanchored A 正文=这是一段不含任何术语的内容甲。\n- id=s3 标题=Unanchored B 正文=这是另一段没有依据的内容乙。","usedRewrite":true,"llmCalls":2,"status":"verified","sourceCoverage":1,"outline":[{"id":"s1","title":"Link-state basics","body":"OSPF floods LSAs and runs Dijkstra on the link-state database.","formula":"cost = 10^8 / bandwidth","speech":"代价等于十的八次方除以带宽","evidence":[{"docId":"d1","page":1,"blocks":["b1"]}]},{"id":"s2","title":"Areas","body":"Each area connects to the backbone area through an area border router.","evidence":[{"docId":"d1","page":1,"blocks":["b3"]}]},{"id":"s3","title":"LSAs","body":"OSPF floods LSAs so every router can run Dijkstra.","evidence":[{"docId":"d1","page":1,"blocks":["b1"]}]}]},"baseline":{"usedRewrite":false,"llmCalls":2,"status":"degraded","warnings":["S8: 定向重写失败（REWRITE_FAILED），保留首轮段落","S8: sourceCoverage=0.3333 低于 0.6，讲义标记 degraded"]},"stillBad":{"requests":2,"usedRewrite":true,"llmCalls":2,"status":"degraded","sourceCoverage":0.3333333333333333,"warnings":["S8: sourceCoverage=0.3333 低于 0.6，讲义标记 degraded"]}}
```

**判定**：PASS。输出 `pass:true`；`anchorBefore` 与 `anchorAfter` 相同（含 formula/speech）、`anchorDiff:""`；`rewrittenSectionIds:["s2","s3"]`；重写 user 只列 `id=s2`/`id=s3`；重写后 `status:verified`、`sourceCoverage:1`；`stillBad.requests:2`、`status:degraded`、`llmCalls:2`。

### AC6

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/qa-agent08-r2/ac6.ts
```

**真实输出**

```text
{"check":"agent08_r2_ac6_quiz_generation_admission_upload_course","pass":true,"enumeratedChecksPass":true,"templateFalsePositiveFree":true,"manual":{"stubCalls":0,"llmCalls":0,"itemCount":1,"items":[{"id":"q-manual-1","courseId":"upload-course","chapterId":"ch1","nodeId":"u-manual","qtype":"single_choice","stem":"Which protocol floods LSAs to share topology?","options":[{"key":"A","text":"OSPF"},{"key":"B","text":"DNS"}],"answerKey":"A","explanation":"OSPF floods LSAs.","evidence":[{"docId":"u1","page":1,"blocks":["p1"]}],"trustTier":"human_verified","usage":"diagnostic"}],"trustTier":"human_verified","usage":"diagnostic","validated":true,"legalEvidence":{"total":1,"legal":1,"invalid":[]},"warnings":[]},"template":{"stubCalls":0,"llmCalls":0,"itemCount":1,"item":{"id":"q-upload-course-u-calc-template-cidr-1","courseId":"upload-course","chapterId":"ch1","nodeId":"u-calc","qtype":"numeric_fill","stem":"一个 IPv4 前缀 /26 包含多少个可用主机地址？","answerKey":"62","numericTolerance":0.62,"explanation":"IPv4 地址共 32 位，主机位为 6 位，可用主机数 2^6 - 2 = 62。","evidence":[{"docId":"u1","page":2,"blocks":["p2"]}],"trustTier":"template_generated","usage":"inline"},"trustTier":"template_generated","usage":"inline","validated":true,"legalEvidence":{"total":1,"legal":1,"invalid":[]},"stats":{"manualCount":0,"templateCount":1,"aiCandidateCount":0,"aiVerifiedCount":0,"aiRejectedCount":0,"openSelfCheckCount":0,"llmCalls":0}},"aiConsistent":{"requestTiers":["reasoning","verify"],"llmCalls":2,"itemCount":1,"item":{"id":"q-upload-course-u-ai-ai-1","courseId":"upload-course","chapterId":"ch1","nodeId":"u-ai","qtype":"single_choice","stem":"Which transport protocol uses a three-way handshake?","options":[{"key":"A","text":"UDP"},{"key":"B","text":"TCP"},{"key":"C","text":"ICMP"},{"key":"D","text":"DNS"}],"answerKey":"B","explanation":"SECRET_EXPLANATION_R2_XYZ_不要泄露","evidence":[{"docId":"u1","page":3,"blocks":["p3"]}],"trustTier":"ai_dual_verified","usage":"inline"},"trustTier":"ai_dual_verified","usage":"inline","validated":true,"legalEvidence":{"total":1,"legal":1,"invalid":[]},"stats":{"manualCount":0,"templateCount":0,"aiCandidateCount":1,"aiVerifiedCount":1,"aiRejectedCount":0,"openSelfCheckCount":0,"llmCalls":2},"verifyLeak":{"userHasAnswerKeyWord":false,"userHasExplanationWord":false,"userHasSecret":false,"systemHasAnswerKeyWord":false,"systemHasExplanationWord":false,"systemHasSecret":false,"userContainsStem":true,"userContainsOptions":true,"userContainsSource":true},"verifyUserText":"请仅根据下列题干、选项与原页块独立作答，不要参考任何未提供的答案。\n题型：single_choice\n题干：Which transport protocol uses a three-way handshake?\n选项：\nA. UDP\nB. TCP\nC. ICMP\nD. DNS\n\n原页块：\n[doc=u1 page=3 block=p3 kind=text]\nTCP uses a three-way handshake: SYN, SYN-ACK, ACK.\n\n只输出 JSON：{\"answer\":\"...\"}","verifySystemText":"# S9 客观题独立盲答 · 通道 B（s9_verify_v1）\n\n你是独立解题者。你只能看到题干、选项与原页块，不会看到参考答案或解析。请仅根据原页块独立作答，不要根据常见套路猜答案。\n\n只输出合法 JSON，不要 Markdown 代码块或额外解释，格式如下：\n{\"answer\":\"A\"}\n\n要求：\n1. single_choice：输出一个选项字母（如 \"A\"）。\n2. true_false：输出字符串 \"true\" 或 \"false\"。\n3. numeric_fill：只输出数值字符串（如 \"62\"）。\n4. 不要输出解释、过程或多余字段。"},"aiInconsistent":{"requestTiers":["reasoning","verify"],"llmCalls":2,"itemCount":0,"degraded":true,"stats":{"manualCount":0,"templateCount":0,"aiCandidateCount":1,"aiVerifiedCount":0,"aiRejectedCount":1,"openSelfCheckCount":2,"llmCalls":2},"warnings":["S9: AI 候选题 #1 盲验答案不一致（通道 A=B，通道 B=A），未入库","S9: 未获得可入库客观题，降级为不计分的开放自检（L0）"],"openSelfChecks":[{"id":"open-upload-course-u-inconsistent-1","courseId":"upload-course","nodeId":"u-inconsistent","prompt":"请用自己的话解释“Subnet mask bits”的核心概念。","scoring":"unscored"},{"id":"open-upload-course-u-inconsistent-2","courseId":"upload-course","nodeId":"u-inconsistent","prompt":"请结合原页内容，举一个“Subnet mask bits”的应用或例子。","scoring":"unscored"}],"allOpenUnscored":true},"dateFalsePositive":{"withModel":{"llmCalls":2,"stubCalls":2,"itemCount":1,"items":[{"id":"q-upload-course-u-date-ai-1","courseId":"upload-course","chapterId":"ch1","nodeId":"u-date","qtype":"true_false","stem":"The exam is on 2026/12/21.","answerKey":"true","explanation":"原页写明日期。","evidence":[{"docId":"u1","page":8,"blocks":["p8"]}],"trustTier":"ai_dual_verified","usage":"diagnostic"}],"stats":{"manualCount":0,"templateCount":0,"aiCandidateCount":1,"aiVerifiedCount":1,"aiRejectedCount":0,"openSelfCheckCount":0,"llmCalls":2},"degraded":false,"templateFalsePositive":false,"requestTiers":["reasoning","verify"]},"noModel":{"itemCount":0,"stats":{"manualCount":0,"templateCount":0,"aiCandidateCount":0,"aiVerifiedCount":0,"aiRejectedCount":0,"openSelfCheckCount":2,"llmCalls":0},"degraded":true,"openSelfChecks":[{"id":"open-upload-course-u-date-1","courseId":"upload-course","nodeId":"u-date","prompt":"请用自己的话解释“Exam schedule”的核心概念。","scoring":"unscored"},{"id":"open-upload-course-u-date-2","courseId":"upload-course","nodeId":"u-date","prompt":"请结合原页内容，举一个“Exam schedule”的应用或例子。","scoring":"unscored"}],"allUnscored":true},"calcNode":{"itemCount":0,"stats":{"manualCount":0,"templateCount":0,"aiCandidateCount":0,"aiVerifiedCount":0,"aiRejectedCount":0,"openSelfCheckCount":2,"llmCalls":0},"degraded":true},"keywordAdjacent":{"itemCount":0,"stats":{"manualCount":0,"templateCount":0,"aiCandidateCount":0,"aiVerifiedCount":0,"aiRejectedCount":0,"openSelfCheckCount":2,"llmCalls":0},"degraded":true},"keywordFraction":{"itemCount":0,"stats":{"manualCount":0,"templateCount":0,"aiCandidateCount":0,"aiVerifiedCount":0,"aiRejectedCount":0,"openSelfCheckCount":2,"llmCalls":0},"degraded":true}},"templatePositiveCidr":{"itemCount":1,"items":[{"id":"q-upload-course-u-private-template-cidr-1","courseId":"upload-course","chapterId":"ch1","nodeId":"u-private","qtype":"numeric_fill","stem":"一个 IPv4 前缀 /12 包含多少个可用主机地址？","answerKey":"1048574","numericTolerance":10485.74,"explanation":"IPv4 地址共 32 位，主机位为 20 位，可用主机数 2^20 - 2 = 1048574。","evidence":[{"docId":"u1","page":9,"blocks":["p9"]}],"trustTier":"template_generated","usage":"diagnostic"}],"stats":{"manualCount":0,"templateCount":1,"aiCandidateCount":0,"aiVerifiedCount":0,"aiRejectedCount":0,"openSelfCheckCount":0,"llmCalls":0},"trustTier":"template_generated","answerKey":"1048574","numericTolerance":10485.74,"evidence":[{"docId":"u1","page":9,"blocks":["p9"]}],"validated":true},"templatePositiveKeyword":{"itemCount":1,"items":[{"id":"q-upload-course-u-calc-template-cidr-1","courseId":"upload-course","chapterId":"ch1","nodeId":"u-calc","qtype":"numeric_fill","stem":"一个 IPv4 前缀 /26 包含多少个可用主机地址？","answerKey":"62","numericTolerance":0.62,"explanation":"IPv4 地址共 32 位，主机位为 6 位，可用主机数 2^6 - 2 = 62。","evidence":[{"docId":"u1","page":2,"blocks":["p2"]}],"trustTier":"template_generated","usage":"inline"}],"trustTier":"template_generated","answerKey":"62","numericTolerance":0.62,"evidence":[{"docId":"u1","page":2,"blocks":["p2"]}],"stats":{"manualCount":0,"templateCount":1,"aiCandidateCount":0,"aiVerifiedCount":0,"aiRejectedCount":0,"openSelfCheckCount":0,"llmCalls":0},"validated":true},"conceptNotShortCircuited":{"itemCount":0,"stats":{"manualCount":0,"templateCount":0,"aiCandidateCount":0,"aiVerifiedCount":0,"aiRejectedCount":0,"openSelfCheckCount":2,"llmCalls":0},"degraded":true,"openSelfChecks":[{"id":"open-upload-course-u-concept-ip-1","courseId":"upload-course","nodeId":"u-concept-ip","prompt":"请用自己的话解释“IPv4 subnetting /26”的核心概念。","scoring":"unscored"},{"id":"open-upload-course-u-concept-ip-2","courseId":"upload-course","nodeId":"u-concept-ip","prompt":"请结合原页内容，举一个“IPv4 subnetting /26”的应用或例子。","scoring":"unscored"}],"openSelfChecksAllUnscored":true},"batch":{"itemCount":4,"perNode":[{"nodeId":"u-manual","count":1,"trustTiers":["human_verified"],"usages":["diagnostic"],"ids":["q-manual-1"],"evidence":[[{"docId":"u1","page":1,"blocks":["p1"]}]],"validated":true},{"nodeId":"u-calc","count":1,"trustTiers":["template_generated"],"usages":["diagnostic"],"ids":["q-upload-course-u-calc-template-cidr-1"],"evidence":[[{"docId":"u1","page":2,"blocks":["p2"]}]],"validated":true},{"nodeId":"u-ai","count":1,"trustTiers":["ai_dual_verified"],"usages":["diagnostic"],"ids":["q-upload-course-u-ai-ai-1"],"evidence":[[{"docId":"u1","page":3,"blocks":["p3"]}]],"validated":true},{"nodeId":"u-binary","count":1,"trustTiers":["template_generated"],"usages":["diagnostic"],"ids":["q-upload-course-u-binary-template-binary-1"],"evidence":[[{"docId":"u1","page":5,"blocks":["p5"]}]],"validated":true}],"degradedNodeIds":[],"openSelfChecks":[],"stats":{"manualCount":1,"templateCount":2,"aiCandidateCount":1,"aiVerifiedCount":1,"aiRejectedCount":0,"openSelfCheckCount":0,"llmCalls":2,"nodeCount":4,"itemCount":4},"legalEvidence":{"total":4,"legal":4,"invalid":[]},"requests":["reasoning:S9:u-ai:generate","verify:S9:u-ai:verify:1"]},"l0":{"noClient":{"itemCount":0,"degraded":true,"openSelfChecks":[{"id":"open-upload-course-u-l0-1","courseId":"upload-course","nodeId":"u-l0","prompt":"请用自己的话解释“DNS resolution”的核心概念。","scoring":"unscored"},{"id":"open-upload-course-u-l0-2","courseId":"upload-course","nodeId":"u-l0","prompt":"请结合原页内容，举一个“DNS resolution”的应用或例子。","scoring":"unscored"}],"allUnscored":true,"warnings":["S9: 缺少模型客户端，跳过 AI 出题","S9: 未获得可入库客观题，降级为不计分的开放自检（L0）"],"llmCalls":0},"thrown":{"itemCount":0,"degraded":true,"allUnscored":true,"warnings":["S9: AI 出题失败（TOKEN_BUDGET_EXCEEDED）","S9: 未获得可入库客观题，降级为不计分的开放自检（L0）"],"stubCalls":1},"flag":{"itemCount":0,"degraded":true,"allUnscored":true,"warnings":["S9: TOKEN_BUDGET_EXCEEDED，跳过 AI 出题","S9: 未获得可入库客观题，降级为不计分的开放自检（L0）"],"stubCalls":0}},"usageThreeStates":[{"requestedUsage":"diagnostic","itemCount":1,"trustTier":"template_generated","usage":"diagnostic","answerKey":"11","numericTolerance":0.11,"evidence":[{"docId":"u1","page":5,"blocks":["p5"]}],"validated":true},{"requestedUsage":"inline","itemCount":1,"trustTier":"template_generated","usage":"inline","answerKey":"11","numericTolerance":0.11,"evidence":[{"docId":"u1","page":5,"blocks":["p5"]}],"validated":true},{"requestedUsage":"selfcheck","itemCount":1,"trustTier":"template_generated","usage":"selfcheck","answerKey":"11","numericTolerance":0.11,"evidence":[{"docId":"u1","page":5,"blocks":["p5"]}],"validated":true}],"numeric":{"functionValues":{"zero":0.01,"minus200":2,"sixtyTwo":0.62,"onePointFive":0.015,"minusPointFour":0.01},"answersAgree":{"singleCase":true,"singleMismatch":false,"boolCase":true,"numericEqual":true,"numericMismatch":false},"manualNumeric":{"item":{"id":"q-num-manual","courseId":"upload-course","chapterId":"ch1","nodeId":"u-num","qtype":"numeric_fill","stem":"What is the numeric tolerance for answer -200?","answerKey":"-200","numericTolerance":2,"explanation":"OSPF floods LSAs.","evidence":[{"docId":"u1","page":7,"blocks":["p7"]}],"trustTier":"human_verified","usage":"inline"},"validated":true},"aiNumeric":{"item":{"id":"q-upload-course-u-num-ai-1","courseId":"upload-course","chapterId":"ch1","nodeId":"u-num","qtype":"numeric_fill","stem":"What is the numeric value?","answerKey":"0","numericTolerance":0.01,"explanation":"zero","evidence":[{"docId":"u1","page":7,"blocks":["p7"]}],"trustTier":"ai_dual_verified","usage":"inline"},"validated":true}}}
```

**附加命令（真实金标前 5 节点 S9 样本）**

```bash
cd H:/ExamGraph && pnpm agent08:gold --s9-only
```

**真实输出**

```text
$ tsx scripts/agent08-gold.ts "--s9-only"
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=3516 outChars=1427
[provider] tier=verify model=qwen3.8-flash elapsedMs=559 outChars=14
{"nodeId":"n-internetwork","itemCount":1,"trustTiers":["ai_dual_verified"],"usages":["inline"],"openSelfChecks":0,"warnings":[]}
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=3449 outChars=1377
[provider] tier=verify model=qwen3.8-flash elapsedMs=722 outChars=14
{"nodeId":"n-l2-switch","itemCount":1,"trustTiers":["ai_dual_verified"],"usages":["inline"],"openSelfChecks":0,"warnings":[]}
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=4083 outChars=1433
[provider] tier=verify model=qwen3.8-flash elapsedMs=847 outChars=14
{"nodeId":"n-router","itemCount":1,"trustTiers":["ai_dual_verified"],"usages":["inline"],"openSelfChecks":0,"warnings":[]}
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=2164 outChars=421
[provider] tier=verify model=qwen3.8-flash elapsedMs=828 outChars=14
{"nodeId":"n-encapsulation","itemCount":1,"trustTiers":["ai_dual_verified"],"usages":["inline"],"openSelfChecks":0,"warnings":[]}
{"nodeId":"n-distance-vector","itemCount":1,"trustTiers":["template_generated"],"usages":["inline"],"openSelfChecks":0,"warnings":[]}
{"s9ReportPath":"H:\\ExamGraph\\.tmp\\workflow\\agent08\\s9-report.json"}
```

**附加命令（上述真实样本证据块回查）**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/qa-agent08-r2/s9-real-inspect.ts
```

**真实输出**

```text
{"model":"qwen3.8-flash","output":[{"nodeId":"n-internetwork","nodeType":"concept","llmCalls":2,"openSelfChecks":0,"warnings":[],"items":[{"id":"q-tcpip-routing-2026-n-internetwork-ai-1","trustTier":"ai_dual_verified","usage":"inline","stem":"According to the course materials, what is the primary reason internetworks exist in modern networks (2026 context)?","answerKey":"A","validated":true,"evidence":[{"docId":"tcpip-2026-pptx","page":6,"blocks":["sp2","note!sp3"],"legal":true,"textPreview":"Heterogeneity: the reason internetworks exist | In the 1999 slide the heterogeneity was in the protocols: Token Ring and Ethernet segments carrying TCP/IP and NetWare a"}]}]},{"nodeId":"n-l2-switch","nodeType":"concept","llmCalls":2,"openSelfChecks":0,"warnings":[],"items":[{"id":"q-tcpip-routing-2026-n-l2-switch-ai-1","trustTier":"ai_dual_verified","usage":"inline","stem":"According to the course material, what is the primary function of Spanning Tree Protocol (STP) in a Layer 2 switched network?","answerKey":"B","validated":true,"evidence":[{"docId":"tcpip-2026-pptx","page":9,"blocks":["sp2"],"legal":true,"textPreview":"Bridges and Layer 2 switches"},{"docId":"tcpip-2026-pptx","page":11,"blocks":["sp24","note!sp3"],"legal":true,"textPreview":"The initial communication from A to B is a broadcast (e.g., ARP Request): every switch floods it, every station examines | Example: user A wants to talk to user B through two switches. The initial communication (ARP, for instance) is a broadca"}]}]},{"nodeId":"n-router","nodeType":"concept","llmCalls":2,"openSelfChecks":0,"warnings":[],"items":[{"id":"q-tcpip-routing-2026-n-router-ai-1","trustTier":"ai_dual_verified","usage":"inline","stem":"According to the course material, what is the primary distinction between the RIB and the FIB in a router's architecture?","answerKey":"A","validated":true,"evidence":[{"docId":"tcpip-2026-pptx","page":15,"blocks":["sp29","note!sp3"],"legal":true,"textPreview":"RIB (Routing Information Base) = what the router knows; FIB (Forwarding Information Base) = what it uses to forward. Pac | The original diagram showed a 1999 router: a hardware buffer per interface, a software buffer, the routing table, the AR"}]}]},{"nodeId":"n-encapsulation","nodeType":"concept","llmCalls":2,"openSelfChecks":0,"warnings":[],"items":[{"id":"q-tcpip-routing-2026-n-encapsulation-ai-1","trustTier":"ai_dual_verified","usage":"inline","stem":"在以太网帧中，EtherType 字段用于标识封装在网络层的数据类型。根据课件内容，IPv4 对应的 EtherType 值是多少？","answerKey":"B","validated":true,"evidence":[{"docId":"tcpip-2026-pptx","page":19,"blocks":["sp30","note!sp3"],"legal":true,"textPreview":"Each layer adds its header on the way out and removes it on the way in (encapsulation)\nThe frame's EtherType (0x0800 IPv | Follow the diagram top to bottom on the sender and bottom to top on the receiver: the transport layer hands a segment to"}]}]},{"nodeId":"n-distance-vector","nodeType":"derivation","llmCalls":0,"openSelfChecks":0,"warnings":[],"items":[{"id":"q-tcpip-routing-2026-n-distance-vector-template-cidr-1","trustTier":"template_generated","usage":"inline","stem":"一个 IPv4 前缀 /12 包含多少个可用主机地址？","answerKey":"1048574","validated":true,"evidence":[{"docId":"tcpip-2026-pptx","page":28,"blocks":["note!sp3"],"legal":true,"textPreview":"Rule: never advertise a route back out the interface you learned it from. In the three-routers-in-a-row example, router "}]}]}]}
```

**判定**：PASS。输出 `pass:true`、`enumeratedChecksPass:true`、`templateFalsePositiveFree:true`。四例：人工题 `human_verified`/`diagnostic` 且 0 模型调用；模板 `/26` 题 `template_generated`/`inline`、`answerKey=62`、`tol=0.62`、0 模型调用；AI 一致题 `ai_dual_verified`/`inline`、verify 输入与 system 均无 `answerKey`/`explanation`/secret 且含题干/选项/源块；AI 不一致题 `itemCount=0`、`aiRejectedCount=1`、warnings 含盲验不一致、`openSelfChecks` 全 `unscored`。日期/分数回归：概念节点+模型走 AI（2 调用、`templateCount=0`）、无模型走 L0 开放自检、计算节点含日期/分数/关键词邻近均 `templateCount=0`；模板正例 `172.16.0.0/12` 推导节点仍出 `template_generated`（`answerKey=1048574`、`tol=10485.74`），概念节点含 `/26` 不被模板短路；批量 4 节点各 1 题、证据 4/4 合法、开放自检 0；L0 无客户端/调用抛超预算/预置 budgetExhausted 均 `degraded=true` 且开放自检全 `unscored`；usage 三态与默认容差边界（0→0.01、-200→2、62→0.62、1.5→0.015、-0.4→0.01）均正确。真实 S9 样本中概念节点 `n-encapsulation` 已走 AI 双通道（不再被模板短路），推导节点 `n-distance-vector` 仍按 `172.16.0.0/12` 命中模板，5 题证据均合法且通过 `QuizItemValidatedSchema`。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | PASS（退出码 0） | 本报告 §7.1 完整输出与 `.tmp/qa-agent08-r2/verify.log`（`VERIFY_EXIT=0`）；含 lint、typecheck、test（agent 16 文件 129 passed、web 17 文件 103 passed、api 18 文件 99 passed、根 14 文件 115 passed 等）、`check:boundaries` 88 文件 0 违规、`check:strict` 正向与反例全 PASS。 |
| `pnpm schema:check` | PASS（32/32 一致，退出码 0） | 本报告 §7.2 完整输出与 `.tmp/qa-agent08-r2/schema-check.log`（`SCHEMA_CHECK_EXIT=0`）；本轮未改 Zod。 |
| 本 feature 的公开契约 | PASS | `packages/schema`、`apps/api` 无候选改动；`packages/agent/src/index.ts` 仅新增 `coverage.js`/`stages/s8-lecture.js`/`stages/s9-quiz.js` 导出；`package.json` 仅新增 `agent08:gold` 脚本；3 个 prompt 文件存在；见 §7.3。 |
| 无密钥入库 | PASS | 源码扫描 `packages/agent` + `scripts/agent08-gold.ts` 0 命中（`SECRET_SCAN_EXIT=1`）；`DASHSCOPE_API_KEY` 仅存在于环境，未出现在源码/日志；见 §7.3。 |
| ADR-3 包边界 | PASS | `check:boundaries` 88 文件 0 违规（§7.1 verify）；`packages/agent` 使用 `node:crypto` 不在 ADR-3 限制的 `packages/{schema,engine,docparse}` 范围。 |
| 候选自带 AGENT-08 单测 | PASS | 3 个测试文件 28 passed（§7.4）。 |
| 候选基线哈希 | PASS | 24 文件全部 OK、`PlanView.vue` 为 DELETED、整表 SHA-256 与派工单一致（§7.5）。 |

### 7.1 全量门禁 `pnpm verify` 完整输出

```bash
cd H:/ExamGraph && EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph' EXAMGRAPH_PG_TEST=1 pnpm verify
```

```text
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
Scope: 9 of 10 workspace projects
packages/schema typecheck$ tsc --noEmit -p tsconfig.json
packages/schema typecheck: Done
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
packages/media typecheck$ tsc --noEmit -p tsconfig.json
packages/db typecheck$ tsc --noEmit -p tsconfig.json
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
packages/schema test:    Start at  20:17:52
packages/schema test:    Duration  294ms (import 58%, tests 27%, transform 11%, worker 3%)
packages/schema test: Done
packages/db test$ vitest run
packages/engine test$ vitest run
packages/media test$ vitest run
packages/docparse test$ vitest run
packages/db test:  RUN  v5.1.2 H:/ExamGraph/packages/db
packages/media test:  RUN  v5.1.2 H:/ExamGraph/packages/media
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/packages/engine
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/packages/docparse
packages/media test:  Test Files  4 passed (4)
packages/media test:       Tests  35 passed (35)
packages/media test:    Start at  20:17:53
packages/media test:    Duration  1.06s (import 74%, tests 12%, transform 8%, worker 5%)
packages/media test: Done
packages/db test:  Test Files  1 passed | 1 skipped (2)
packages/db test:       Tests  38 passed | 6 skipped (44)
packages/db test:    Start at  20:17:53
packages/db test:    Duration  1.25s (import 95%, worker 2%, transform 2%, tests 1%)
packages/db test: Done
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/docparse test:    Start at  20:17:53
packages/docparse test:    Duration  1.31s (tests 48%, import 40%, transform 7%, worker 5%)
packages/docparse test: Done
packages/engine test:  Test Files  14 passed (14)
packages/engine test:       Tests  207 passed (207)
packages/engine test:    Start at  20:17:53
packages/engine test:    Duration  43.58s (tests 95%, import 3%, transform 1%)
packages/engine test: Done
apps/web test$ vitest run
packages/agent test$ vitest run
packages/eval test$ vitest run
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/packages/agent
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/packages/eval
apps/web test:  RUN  v5.1.2 H:/ExamGraph/apps/web
apps/web test:  Test Files  17 passed (17)
apps/web test:       Tests  103 passed (103)
apps/web test:    Start at  20:18:37
apps/web test:    Duration  2.79s (environment 86%, import 8%, tests 5%, transform 1%)
apps/web test: Done
packages/agent test:  Test Files  16 passed (16)
packages/agent test:       Tests  129 passed (129)
packages/agent test:    Start at  20:18:37
packages/agent test:    Duration  3.78s (import 58%, tests 35%, transform 5%, worker 2%)
packages/agent test: Done
packages/eval test:  Test Files  6 passed (6)
packages/eval test:       Tests  32 passed (32)
packages/eval test:    Start at  20:18:37
packages/eval test:    Duration  4.34s (tests 75%, import 20%, transform 3%, worker 1%)
packages/eval test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/apps/api
apps/api test: {"level":30,"time":1797855523649,"pid":80452,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1797855523653,"pid":80452,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":3.090900000000147,"msg":"request completed"}
apps/api test:  Test Files  18 passed (18)
apps/api test:       Tests  99 passed (99)
apps/api test:    Start at  20:18:41
apps/api test:    Duration  8.60s (tests 70%, import 27%, transform 2%, worker 1%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph


 Test Files  14 passed (14)
      Tests  115 passed (115)
   Start at  20:18:50
   Duration  8.14s (tests 91%, import 6%, transform 2%)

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
.tmp/strict-7RMnFv/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-7RMnFv/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-7RMnFv/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-7RMnFv/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
```

（命令退出码：`VERIFY_EXIT=0`。）

### 7.2 `pnpm schema:check` 完整输出

```bash
cd H:/ExamGraph && pnpm schema:check
```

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

（命令退出码：`SCHEMA_CHECK_EXIT=0`。）

### 7.3 本 feature 契约、导出与密钥扫描输出

```bash
cd H:/ExamGraph && git status --porcelain -- packages/schema apps/api && git diff -- package.json packages/agent/src/index.ts && ls -1 packages/agent/prompts/s8_v1.md packages/agent/prompts/s9_generate_v1.md packages/agent/prompts/s9_verify_v1.md && grep -rnE "(sk-[A-Za-z0-9]{16,}|DASHSCOPE_API_KEY[[:space:]]*=[[:space:]]*['\"]?[A-Za-z0-9])" packages/agent scripts/agent08-gold.ts; echo "SECRET_SCAN_EXIT=$?"
```

```text
=== git status schema/api ===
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
=== agent index.ts diff ===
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
=== prompt files ===
packages/agent/prompts/s8_v1.md
packages/agent/prompts/s9_generate_v1.md
packages/agent/prompts/s9_verify_v1.md
=== secret scan (packages/agent + scripts/agent08-gold.ts) ===
SECRET_SCAN_EXIT=1
```

### 7.4 候选自带单测输出

```bash
cd H:/ExamGraph && pnpm --filter @examgraph/agent exec vitest run src/stages/s8-lecture.test.ts src/stages/s9-quiz.test.ts src/coverage.test.ts
```

```text

 RUN  v5.1.2 H:/ExamGraph/packages/agent


 Test Files  3 passed (3)
      Tests  28 passed (28)
   Start at  20:19:20
   Duration  438ms (import 66%, transform 25%, tests 7%, worker 2%)
```

### 7.5 候选基线哈希复核输出

```bash
cd H:/ExamGraph && sha256sum -c .tmp/workflow/baseline-web06-agent08-r2.sha256
```

```text
apps/web/e2e/mock-api-server.mjs: OK
apps/web/e2e/web06.spec.ts: OK
apps/web/src/api/client.test.ts: OK
apps/web/src/api/client.ts: OK
apps/web/src/components/TaskCard.test.ts: OK
apps/web/src/components/TaskCard.vue: OK
apps/web/src/lib/plan.test.ts: OK
apps/web/src/lib/plan.ts: OK
apps/web/src/router/index.ts: OK
apps/web/src/testing/fake-api.ts: OK
apps/web/src/views/Plan.test.ts: OK
apps/web/src/views/Plan.vue: OK
package.json: OK
packages/agent/prompts/s8_v1.md: OK
packages/agent/prompts/s9_generate_v1.md: OK
packages/agent/prompts/s9_verify_v1.md: OK
packages/agent/src/coverage.test.ts: OK
packages/agent/src/coverage.ts: OK
packages/agent/src/index.ts: OK
packages/agent/src/stages/s8-lecture.test.ts: OK
packages/agent/src/stages/s8-lecture.ts: OK
packages/agent/src/stages/s9-quiz.test.ts: OK
packages/agent/src/stages/s9-quiz.ts: OK
scripts/agent08-gold.ts: OK
sha256sum: WARNING: 1 line is improperly formatted
HASH_CHECK_EXIT=0
```

## 八、规格疑问

- **D10 记录同步（非阻塞）**：派工单注明「短源页的基数见 D10」，实现注释称 D10 降级形状于 2026-12-21 获负责人授权按建议执行（保留共享 `Lecture` schema 的 3–6 段/2–4 误区/3 自问；短源页按句/分句/词切分补足 3 段并逐段引用真实源块；段术语集合为空按未锚定），本轮据此验收通过；但 `docs/handoff.md` §十一「仍需负责人裁决」表的 D10 行尚未标注已裁决/同步，建议归档时补记，不影响本轮判定。
- **AC6 模板适用范围**：规格 §5.11 写「模板生成兜底…计算型节点优先走这条」，未明确非计算节点能否命中模板；round 2 实现将参数化模板限定为 `calculation/derivation` 节点，并在 AC6 日期/分数回归与真实样本中验证普通概念节点走 AI 双通道或 L0 开放自检，满足「普通上传课程有来源」的 AC6 判据；无阻塞疑问。

## 九、结论摘要（不超过 5 行）

AGENT-08 round 2 总判定 **PASS**：AC1–AC6 全 PASS，批次附加检查（`pnpm verify` 退出 0、`pnpm schema:check` 32/32、契约/密钥/ADR-3 边界）全过。主金标 50 节点独立重算 `meanSourceCoverage=0.8356666666666667 ≥ 0.75`，251 段缺失合法证据 0，降级/定向重写/题库准入与日期分数回归均符合预期。下一步由父 Agent 归档报告、更新索引与清单状态并按 feature 提交。
