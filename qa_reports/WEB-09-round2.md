# 验收报告 · WEB-09

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | WEB-09 |
| feature_title | 练习视图：随堂题作答、即时判分、解析展示、结果回写掌握度 |
| 轮次 | round 2 |
| **本期项目进展日期** | **2026-12-22 / T9** |
| 报告生成时间 | 2026-12-22 18:19 |
| 代码基线 | `HEAD cc7f958d7fb81fb1d36c7d13bbe96f247f120b42` + 21 个待提交变更文件（不含 `qa_reports/`），`BUNDLE_SHA256=165aa30411ccac2e3f287b451b64d7cd7260c78efdc8db20b92b4a8cf8ac1bb4` |
| 验收方 | `QA-WEB08-09-R2`（独立验收子 Agent） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 真实 Fastify + Postgres + `@examgraph/engine` 下单选、判断、数值填空（容差 0.5：`62.4` 对、`63.0` 错）各答对错一次共 6 次 HTTP 200 返回均准确含 `explanation`，三级 `trustTier` 标签齐全；见 §六 AC1。 |
| AC2 | PASS | 抓包 3 次 `POST /api/v1/grade` 请求体严格为 `["answer","itemId"]`，`GET /quiz` 返回 5 题 `quizLeakedKeysCount=0`；见 §六 AC2。 |
| AC3 | PASS | `2/3`（初值 `0.6`）→ `0.62` 且显示 `已保留完成状态`、`3/3`（初值 `0.98`）→ `0.95` 截顶、`done` 保留并落库 `practice` 事件；`!isDone` 组（`0/3`，初值 `0.6`）→ `0.42` 且显示 `不改变完成状态`（round 1 观察项已闭环）；见 §六 AC3。 |
| 批次附加检查 | PASS | 同批共同基线 `EXAMGRAPH_PG_TEST=1 pnpm verify` 退出码 `0`、`UNHANDLED_HITS=0`（round 1 阻塞项已闭环），另连跑 5 次 `api02` 全 `0`；其余附加检查全过，引用 [`qa_reports/WEB-08-round2.md`](WEB-08-round2.md) §七。 |

## 三、通过 / 失败原因

全部 AC（`AC1`–`AC3`）及批次附加检查均达成，无 FAIL、无 BLOCKED。

### round 1 阻塞项与观察项闭环核对
1. **round 1 阻塞项 `api02.integration.test.ts` 未捕获拒绝（已闭环）**：
   - `apps/api/src/api02.integration.test.ts:502,510,556,576-577,601,611` 增加 `genStarted` 同步信号后再 `reject`/`resolve`。全量 `EXAMGRAPH_PG_TEST=1 pnpm verify` 退出码 `0`（`UNHANDLED_HITS=0`），`api02` 连续 5 次单跑均 exit `0`。完整输出见 [`qa_reports/WEB-08-round2.md`](WEB-08-round2.md) §7.1–§7.2。
2. **round 1 观察项 `WEB-09 AC3` `!isDone` 随堂汇总文案（已闭环）**：
   - `apps/web/src/components/learn/PracticeView.vue:265` 已改为 `{{ isDone ? '已保留完成状态' : '不改变完成状态' }}`。
   - 实测：`group1`（`done=['n_prac_ac2a79ab']`）输出 `（原 0.60，已保留完成状态）`；`group3`（`done=[]`）输出 `（原 0.60，不改变完成状态）`。

### 非阻塞观察（不影响本项 AC 判定）
1. **自检失败节点落入 `plan.sprint` 而非 `plan.tasks`**：在 `qa-r2-w09-extra.log` 中 `pracPenaltyInLatestPlan` 字段为 `undefined`（被 `JSON.stringify` 省略），经纯引擎复现脚本（`.tmp/workflow/qa-r2-check-penalty.ts`）与长尾段联调脚本（`qa-r2-extra-edge.log`）证实：因 `ENGINE-04`（`packages/engine/src/tiers.ts:73-77`）将未入主线的 `selfcheckFailed` 节点优先排入 `plan.sprint`，且 `design.judgments`（`packages/engine/src/design.ts:50-52`）仅包含 `plan.tasks` 节点，故 `n_prac` / `n_tall` 未出现在 `design.judgments` 中（`n_other` 在 `tasks` 中时其 `factors.penalty` 正常为 `0.25`、`confusion=0.5700000000000001`）。`WEB-09` 本身已完整调用 `POST /plan` 并传入 `addSelfcheckFailed: [nodeId]`，服务端 `api.user_study_state.done` 精确移出当前节点并保留他节点（`["n_other_f7269a5c"]`），`p` 置 `0.5`，`api.plan_feedback` 增量保留旧行，`plans` 行数 `2→3`。
2. **随堂汇总 `isDone` 响应式文案切换**：若用户在已完成节点先完成随堂练习（显示 `已保留完成状态`），随后在同一页面未通过节点自检导致 `isDone` 变为 `false`，上方随堂横幅会响应式变为 `不改变完成状态`（语义仍正确，仅作 UI 观察记录）。

## 四、复现步骤

```powershell
# 环境：Windows 11 / PowerShell 5.1 / Node 22.20.0 / pnpm / Postgres 16 (localhost:15432)
Set-Location H:\ExamGraph

# 1. 真实 Fastify + Postgres + Chromium（4275/4276）逐项核验 WEB-09
$env:EXAMGRAPH_TEST_DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm exec tsx .tmp/workflow/qa-web09.ts ac1 *> .tmp/workflow/qa-r2-w09-ac1.log
pnpm exec tsx .tmp/workflow/qa-web09.ts ac2 *> .tmp/workflow/qa-r2-w09-ac2.log
pnpm exec tsx .tmp/workflow/qa-web09.ts ac3 *> .tmp/workflow/qa-r2-w09-ac3.log
pnpm exec tsx .tmp/workflow/qa-web09.ts extra *> .tmp/workflow/qa-r2-w09-extra.log
pnpm exec tsx .tmp/workflow/qa-r2-extra-edge.ts *> .tmp/workflow/qa-r2-extra-edge.log
node .tmp/workflow/qa-db-clean-check.mjs

# 2. 复核 sprint/judgments 行为（纯引擎，无需数据库）
pnpm exec tsx .tmp/workflow/qa-r2-check-penalty.ts

# 3. 同批全量验证、构建与 e2e（见 WEB-08-round2.md §四 与 §七）
$env:EXAMGRAPH_PG_TEST = '1'
pnpm verify *> .tmp/workflow/qa-r2-verify.log
Write-Output "VERIFY_EXIT=$LASTEXITCODE"
```

**复现稳定性**：全部核验项均稳定复现通过；`LEFTOVER_QA_USERS=0 []`。

**最小复现数据**：`.tmp/workflow/qa-web09.ts`（含 `single_choice`、`true_false`、`numeric_fill` 容差 `0.5`、`usage='inline'|'selfcheck'`、三级 `trustTier`）、`.tmp/workflow/qa-r2-extra-edge.ts`、`.tmp/workflow/qa-r2-check-penalty.ts`。

## 五、解决方案

无阻塞性待修项，本 feature 全部 AC 与批次附加检查均已通过。以下为可选非阻塞后续关注点（不阻断本次提交）：
- **关注项 1（`qa-web09.ts` 断言补充）**：后续复用 `qa-web09.ts extra` 时，可一并检查 `latestPlan.payload.sprint` 是否包含 `c.nPrac` 且 `api.user_study_state.state.done` 保留他节点，避免只查 `design.judgments` 因 `n_prac` 入 `sprint` 而产生 `undefined`。
- **关注项 2（`PracticeView.vue:265` 文案快照）**：若后续产品希望随堂结算横幅锁定结算当时的 `isDone` 状态（而非随自检结果联动改字），可在 `InlineSummaryInfo` 增加 `wasDone: boolean` 字段；回归风险低，预计工作量 15 分钟。

**回归复跑清单**（如后续改动 `PracticeView.vue`、`practice.ts` 或 `Learn.vue`）：
- `WEB-09 AC1`–`AC3`、`apps/web/src/lib/practice.test.ts`、`apps/web/src/views/Learn.test.ts` 与 `apps/web/e2e/web09.spec.ts`。

## 六、证据附录

### AC1

**执行命令**

```powershell
Set-Location H:\ExamGraph
$env:EXAMGRAPH_TEST_DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm exec tsx .tmp/workflow/qa-web09.ts ac1 *> .tmp/workflow/qa-r2-w09-ac1.log
Write-Output "w09-ac1_EXIT=$LASTEXITCODE"
```

**真实输出**（`.tmp/workflow/qa-r2-w09-ac1.log`，`w09-ac1_EXIT=0`）

```text
=== WEB-09 AC1 ===
{
  "sixResults": [
    {
      "itemId": "qi_sc_6575ebc1",
      "answer": "B",
      "status": 200,
      "response": {
        "correct": true,
        "explanation": "IPv4 共 32 位，32-24=8 位主机位。"
      }
    },
    {
      "itemId": "qi_tf_6575ebc1",
      "answer": "false",
      "status": 200,
      "response": {
        "correct": false,
        "explanation": "LPM 选择掩码长度最大的匹配项。"
      }
    },
    {
      "itemId": "qi_num_6575ebc1",
      "answer": "62.4",
      "status": 200,
      "response": {
        "correct": true,
        "explanation": "2^(32-26) - 2 = 62。"
      }
    },
    {
      "itemId": "qi_sc_6575ebc1",
      "answer": "A",
      "status": 200,
      "response": {
        "correct": false,
        "explanation": "IPv4 共 32 位，32-24=8 位主机位。"
      }
    },
    {
      "itemId": "qi_tf_6575ebc1",
      "answer": "true",
      "status": 200,
      "response": {
        "correct": true,
        "explanation": "LPM 选择掩码长度最大的匹配项。"
      }
    },
    {
      "itemId": "qi_num_6575ebc1",
      "answer": "63.0",
      "status": 200,
      "response": {
        "correct": false,
        "explanation": "2^(32-26) - 2 = 62。"
      }
    }
  ],
  "trustBadges": [
    {
      "tier": "ai_dual_verified",
      "text": "AI 双通道核验"
    },
    {
      "tier": "human_verified",
      "text": "人工核验"
    },
    {
      "tier": "template_generated",
      "text": "模板生成"
    },
    {
      "tier": "human_verified",
      "text": "人工核验"
    },
    {
      "tier": "template_generated",
      "text": "模板生成"
    }
  ]
}
```

**判定**：`PASS`（三种题型各答对错一次共 6 次判分结果全部准确且含解析，数值容差边界 `62.4` 对、`63.0` 错，三级 `trustTier` 中文标签均展示）。

### AC2

**执行命令**

```powershell
Set-Location H:\ExamGraph
$env:EXAMGRAPH_TEST_DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm exec tsx .tmp/workflow/qa-web09.ts ac2 *> .tmp/workflow/qa-r2-w09-ac2.log
Write-Output "w09-ac2_EXIT=$LASTEXITCODE"
```

**真实输出**（`.tmp/workflow/qa-r2-w09-ac2.log`，`w09-ac2_EXIT=0`）

```text
=== WEB-09 AC2 ===
{
  "gradeCallCount": 3,
  "gradeCalls": [
    {
      "rawBody": "{\"itemId\":\"qi_sc_4050b9bf\",\"answer\":\"B\"}",
      "parsedKeys": [
        "answer",
        "itemId"
      ]
    },
    {
      "rawBody": "{\"itemId\":\"qi_tf_4050b9bf\",\"answer\":\"true\"}",
      "parsedKeys": [
        "answer",
        "itemId"
      ]
    },
    {
      "rawBody": "{\"itemId\":\"qi_num_4050b9bf\",\"answer\":\"62\"}",
      "parsedKeys": [
        "answer",
        "itemId"
      ]
    }
  ],
  "quizItemCount": 5,
  "sampleQuizKeys": [
    "chapterId",
    "courseId",
    "evidence",
    "id",
    "nodeId",
    "qtype",
    "stem",
    "trustTier",
    "usage"
  ],
  "quizLeakedKeysCount": 0
}
```

**判定**：`PASS`（全部 `/grade` 请求体严格只含 `itemId` 与 `answer`，`GET /quiz` 返回投影零泄露 `answerKey`/`explanation`/`numericTolerance`）。

### AC3

**执行命令**

```powershell
Set-Location H:\ExamGraph
$env:EXAMGRAPH_TEST_DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm exec tsx .tmp/workflow/qa-web09.ts ac3 *> .tmp/workflow/qa-r2-w09-ac3.log
Write-Output "w09-ac3_EXIT=$LASTEXITCODE"
```

**真实输出**（`.tmp/workflow/qa-r2-w09-ac3.log`，`w09-ac3_EXIT=0`）

```text
=== WEB-09 AC3 ===
{
  "group1_2of3_from_0_6": {
    "expectedP": 0.62,
    "apiDone": [
      "n_prac_ac2a79ab"
    ],
    "apiNodeState": {
      "p": 0.62,
      "source": "completed",
      "updatedAt": "2026-12-22T08:39:16.784Z"
    },
    "dbNodeState": [
      {
        "node_id": "n_prac_ac2a79ab",
        "p": 0.62,
        "source": "completed"
      }
    ],
    "practiceEvents": [
      {
        "node_id": "n_prac_ac2a79ab",
        "mode": "practice",
        "action": "practice"
      }
    ],
    "banner": "随堂正确率 67%（2/3）， 掌握度已更新为 0.62 （原 0.60，已保留完成状态）  重做本组"
  },
  "group2_cap_3of3_from_0_98": {
    "expectedP": 0.95,
    "apiDone": [
      "n_prac_fa28defb"
    ],
    "apiNodeState": {
      "p": 0.95,
      "source": "completed",
      "updatedAt": "2026-12-22T08:39:17.885Z"
    },
    "dbNodeState": [
      {
        "node_id": "n_prac_fa28defb",
        "p": 0.95,
        "source": "completed"
      }
    ],
    "practiceEvents": [
      {
        "node_id": "n_prac_fa28defb",
        "mode": "practice",
        "action": "practice"
      }
    ]
  },
  "group3_notDone_0of3_from_0_6": {
    "expectedP": 0.42,
    "dbNodeState": [
      {
        "node_id": "n_prac_0fde301d",
        "p": 0.42,
        "source": "default"
      }
    ],
    "banner": "随堂正确率 0%（0/3）， 掌握度已更新为 0.42 （原 0.60，不改变完成状态）  重做本组"
  }
}
```

**判定**：`PASS`（三组计算值与服务端 `GET /state` 及 Postgres `public.user_node_state` 完全一致，已完成节点保留在 `done`，`learning_events` 落库 `practice`；round 1 的 `!isDone` 文案观察项已闭环，显示 `不改变完成状态`）。

### 额外核验（L0 开放自检、跳过/失败重排、`addSelfcheckFailed` 增量保留、`dry-run`、非法 `nodeId` 与 `user_study_state` JSONB）

**执行命令**

```powershell
Set-Location H:\ExamGraph
$env:EXAMGRAPH_TEST_DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm exec tsx .tmp/workflow/qa-web09.ts extra *> .tmp/workflow/qa-r2-w09-extra.log
Write-Output "w09-extra_EXIT=$LASTEXITCODE"
pnpm exec tsx .tmp/workflow/qa-r2-check-penalty.ts
```

**真实输出 1**（`.tmp/workflow/qa-r2-w09-extra.log`，`w09-extra_EXIT=0`）

```text
=== WEB-09 EXTRA ===
{
  "openSelfcheckText": "开放自检（不判分 · L0 口头自查）以下开放问题用于费曼式自查，不调用判分接口，也不修改掌握度。什么是前缀长度？为什么可用主机要减二？特殊掩码 /32 表示什么？",
  "gradeAfterOpen": 0,
  "gradeAfterSkip": 0,
  "afterSkip": {
    "done": [
      "n_prac_a98c7faa"
    ],
    "p": 0.9
  },
  "afterFail": {
    "summary": "自检未通过，掌握度调整至 0.50，已移出已完成并触发重排。",
    "done": [],
    "p": 0.5,
    "planCountBefore": 2,
    "planCountAfter": 3,
    "feedbackRows": [
      {
        "node_id": "n_other_a98c7faa",
        "kind": "selfcheck_failed"
      },
      {
        "node_id": "n_prac_a98c7faa",
        "kind": "selfcheck_failed"
      }
    ],
    "keptOtherNodeFeedback": true
  },
  "dryRun": {
    "status": 200,
    "dryRunFlag": true,
    "planCountAfterDry": 3,
    "feedbackUnchanged": true
  },
  "invalidNodeId": {
    "status": 400,
    "body": {
      "error": {
        "code": "INVALID_PAYLOAD",
        "message": "addSelfcheckFailed 包含不在图谱中的节点",
        "retryable": false
      }
    }
  }
}
```

**真实输出 2**（`api.user_study_state` JSONB 直查，来自 `.tmp/workflow/qa-r2-extra-edge.log` 节选，`EXTRA_EDGE_EXIT=0`）

```text
  "selfcheckFailUserStudyStateDb": {
    "nTall": "n_tall_f7269a5c",
    "nOtherDone": "n_other_f7269a5c",
    "done": [
      "n_other_f7269a5c"
    ],
    "nTallP": 0.5,
    "nOtherDoneP": 0.2,
    "userNodeStateRows": [
      {
        "node_id": "n_59_f7269a5c",
        "p": 0.2,
        "source": "default"
      },
      {
        "node_id": "n_60_f7269a5c",
        "p": 0.2,
        "source": "default"
      },
      {
        "node_id": "n_deg80_f7269a5c",
        "p": 0.2,
        "source": "default"
      },
      {
        "node_id": "n_other_f7269a5c",
        "p": 0.2,
        "source": "completed"
      },
      {
        "node_id": "n_tall_f7269a5c",
        "p": 0.5,
        "source": "completed"
      }
    ],
    "latestPlanTaskNodeIds": [
      "n_59_f7269a5c",
      "n_60_f7269a5c",
      "n_deg80_f7269a5c"
    ],
    "latestPlanJudgments": [
      {
        "nodeId": "n_59_f7269a5c",
        "confusion": 0.24500000000000002,
        "penalty": 0
      },
      {
        "nodeId": "n_60_f7269a5c",
        "confusion": 0.24500000000000002,
        "penalty": 0
      },
      {
        "nodeId": "n_deg80_f7269a5c",
        "confusion": 0.24500000000000002,
        "penalty": 0
      }
    ],
```

**真实输出 3**（纯引擎复现 `qa-r2-check-penalty.ts`，退出码 `0`）

```text
{
  "tasks": [
    "n_other"
  ],
  "sprint": [
    "n_prac"
  ],
  "judgments": [
    {
      "nodeId": "n_other",
      "penalty": 0.25,
      "confusion": 0.5700000000000001
    }
  ],
  "expected": {
    "before": 28,
    "after": 54,
    "target": 80,
    "threshold": 80,
    "feasible": false
  }
}
```

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| 基线 21 文件 SHA-256 与 `BUNDLE_SHA256`（验收前后） | PASS | 引用 [`qa_reports/WEB-08-round2.md`](WEB-08-round2.md) §七 / §7.5 |
| `EXAMGRAPH_PG_TEST=1 pnpm verify` | PASS | 引用 [`qa_reports/WEB-08-round2.md`](WEB-08-round2.md) §7.1（`VERIFY_EXIT=0`，`UNHANDLED_HITS=0`） |
| `api02.integration.test.ts` 连跑 5 次 | PASS | 引用 [`qa_reports/WEB-08-round2.md`](WEB-08-round2.md) §7.2（5/5 exit `0`） |
| `pnpm schema:check` | PASS | 引用 [`qa_reports/WEB-08-round2.md`](WEB-08-round2.md) §7.3（32/32 一致） |
| `pnpm --filter @examgraph/web build` 与 `test:e2e` | PASS | 引用 [`qa_reports/WEB-08-round2.md`](WEB-08-round2.md) §7.4（`BUILD_EXIT=0`、`31 passed`） |
| 本 feature 公开契约（`addSelfcheckFailed` 向后兼容、不删历史行、未改 schema/DB 枚举） | PASS | 见 §六额外核验与 [`qa_reports/WEB-08-round2.md`](WEB-08-round2.md) §七 |
| 无密钥入库与数据库清理 | PASS | 引用 [`qa_reports/WEB-08-round2.md`](WEB-08-round2.md) §7.5（`SECRET_HITS=0`、`LEFTOVER_QA_USERS=0 []`） |
| `WEB-07` P2 真实栈去重回归（默认 60/min） | PASS | 引用 [`qa_reports/WEB-08-round2.md`](WEB-08-round2.md) §7.6 |

## 八、规格疑问（可选）

- 疑问：无阻塞性规格冲突。附注一项跨模块观察：在两节点小课（`target=80`、`p=0.5` 与 `p=0.2`、`dailyBudget=180`）下，纯引擎 `planSchedule` 即使 `expected.after=54 < 80` 且预算充裕仍将 `selfcheckFailed` 的 `n_prac` 排入 `sprint` 而非 `tasks`（`qa-r2-check-penalty.ts`），导致 `design.judgments` 仅含 `n_other`（`penalty=0.25`）。该行为属已归档 `ENGINE-03/04/10` 既有逻辑，不影响 `WEB-09` 本轮判定，供后续检视是否符合预期。
- 需裁决方：项目负责人（仅后续参考，不阻塞 `WEB-09`）。

## 九、结论摘要

`WEB-09` round 2 全部三条验收项（`AC1`–`AC3`）以及三级 `trustTier`、L0 开放自检不判分、跳过/失败重排、`addSelfcheckFailed` 增量保留、`dry-run` 零写入、非法 `nodeId` `400`、`user_study_state` JSONB 精确移出当前节点并保留他节点均在真实栈实测通过。round 1 阻塞项 `api02` 竞态已消除（`VERIFY_EXIT=0`、连跑 5 次全 `0`），`!isDone` 汇总文案观察项已闭环（`不改变完成状态`）。总判定 **`PASS`**，可归档提交。
