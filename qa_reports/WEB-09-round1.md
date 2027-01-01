# 验收报告 · WEB-09

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | WEB-09 |
| feature_title | 练习视图：随堂题作答、即时判分、解析展示、结果回写掌握度 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-22 / T9** |
| 报告生成时间 | 2026-12-22 16:33 |
| 代码基线 | `HEAD cc7f958d7fb81fb1d36c7d13bbe96f247f120b42` + 21 个待提交变更文件，`BUNDLE_SHA256=b0d0d06c9359230f3d79a2acb52fa8cfb49530ca2669af0bb04e6e7e22207553` |
| 验收方 | `QA-WEB08-09-R1`（独立验收子 Agent） |
| 判定 | **FAIL** |

## 二、验收结果

**总判定：`FAIL`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 真实 Fastify + Postgres + `@examgraph/engine` `grade()` 下，单选/判断/数值填空（容差 0.5）各答对错一次共 6 次返回均准确含 `explanation`；见 §六 AC1。 |
| AC2 | PASS | 抓包全部 3 次 `POST /api/v1/grade` 请求体严格为 `["answer","itemId"]`，`GET /quiz` 返回 5 题零泄露 `answerKey`/`explanation`/`numericTolerance`；见 §六 AC2。 |
| AC3 | PASS | `2/3`（初值 `0.6`）→ `0.62`、`3/3`（初值 `0.98`）→ `0.95` 截顶，服务端 `GET /state`、`public.user_node_state` 均一致，`done` 均保留，`public.learning_events` 落库 `action='practice'`；见 §六 AC3。 |
| 批次附加检查 `pnpm verify` | **FAIL** | 同批共同基线执行 `EXAMGRAPH_PG_TEST=1 pnpm verify` 在 `apps/api/src/api02.integration.test.ts:573:24` 触发未捕获拒绝 `Error: LLM_TEMP_FAILURE`（`VERIFY_EXIT=1`），见 `qa_reports/WEB-08-round1.md` §三与 §七。 |

## 三、通过 / 失败原因

### 批次附加检查 `EXAMGRAPH_PG_TEST=1 pnpm verify` 失败（同批阻塞总判定）
- **期望**：同一共同基线执行 `EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph' EXAMGRAPH_PG_TEST=1 pnpm verify` 退出码 `0` 且无未捕获异常；依 `qa_template.md` 总判定规则，全部 AC 为 `PASS` 且批次附加检查全过才可判 `PASS`。
- **实际**：`WEB-09` 自身三条 AC 与全部额外核验（`trustTier`、自检跳过/失败重排、`addSelfcheckFailed` 保留他节点历史行、`dry-run` 零写入、非法 `nodeId` `400`、L0 开放自检不判分）均实测通过；但共享基线上的 `EXAMGRAPH_PG_TEST=1 pnpm verify` 在 `apps/api/src/api02.integration.test.ts:573:24` 触发 `Unhandled Rejection: Error: LLM_TEMP_FAILURE`，`apps/api` 以 `Exit status 1` 失败中止。完整输出见 [`qa_reports/WEB-08-round1.md`](WEB-08-round1.md) §7.2。
- **定位**：`apps/api/src/api02.integration.test.ts:553-573` 与 `apps/api/src/routes/lectures.ts:462-468`（异步 `markJobRunning` 完成后才进入 `generator` 挂载 rejection handler）。
- **影响范围**：共享批基线无法通过全量 `pnpm verify`，按不可协商规则连带影响本批总判定（`WEB-09` 功能代码本身无阻塞缺陷）。
- **严重级别**：P1（同批 CI/全量校验阻断）。

### 非阻塞观察（不影响 AC 判定）
1. **未完成节点随堂汇总文案不准确**：`apps/web/src/components/learn/PracticeView.vue:264` 固定输出 `（原 0.60，已保留完成状态）`。在 §六 AC3 第 3 组（节点不在 `done`、`source='default'`、`p: 0.6→0.42`）实测仍显示 `已保留完成状态`，建议按 `isDone` 条件区分文案。

## 四、复现步骤

```powershell
# 环境：Windows 11 / PowerShell 5.1 / Node 22.20.0 / pnpm 11.1.3 / Postgres 16 (localhost:15432)
Set-Location H:\ExamGraph

# 1. 复跑真实 Fastify + Postgres + Chromium 的 WEB-09 独立核验脚本
$env:EXAMGRAPH_TEST_DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm exec tsx .tmp/workflow/qa-web09.ts ac1
pnpm exec tsx .tmp/workflow/qa-web09.ts ac2
pnpm exec tsx .tmp/workflow/qa-web09.ts ac3
pnpm exec tsx .tmp/workflow/qa-web09.ts extra

# 2. 复现同批 pnpm verify 失败（api02 未捕获拒绝）
$env:EXAMGRAPH_PG_TEST = '1'
pnpm verify > .tmp/workflow/qa-verify.log 2>&1
Write-Host "VERIFY_EXIT=$LASTEXITCODE"
Select-String -Path .tmp/workflow/qa-verify.log -Pattern 'Unhandled|LLM_TEMP_FAILURE|Exit status|Errors'
```

**复现稳定性**：`WEB-09` 四项实测每次必现通过；`pnpm verify` 的 `api02` 竞态在高负载全量执行时出现（1/1），单跑 3 次 `api02.integration.test.ts` 为 0/3。

**最小复现数据**：`apps/api/src/api02.integration.test.ts:553-573`（批次失败）；`WEB-09` 第 3 组文案观察可在 `PracticeView.vue:264` 传入未加入 `done` 的节点复现。

## 五、解决方案

**修复方案 A（推荐）**
- 改动文件：`apps/api/src/api02.integration.test.ts`
- 改动内容：在 `api02.integration.test.ts` 第 501–511 行增加 `genStarted = deferred<void>()`，于 `lectureGenerator` 入口 `resolve()`，并在第 573 行 `currentGate.reject(...)` 前 `await genStarted.promise`（详见 `qa_reports/WEB-08-round1.md` §五）。
- 可选顺带改进（非阻塞）：在 `PracticeView.vue` 新增 `isDone?: boolean` prop（或由 `Learn.vue` 传入），仅当 `isDone === true` 时显示 `已保留完成状态`，否则显示 `不改变完成状态`。
- 回归风险：仅收紧 `api02` 集成测试同步点，不影响 `WEB-09` 逻辑；若调整 `PracticeView.vue` 文案则同步核对 `web09.spec.ts` 与 `Learn.test.ts`。
- 预计工作量：15 分钟（可选文案优化 +10 分钟）。

**验收复跑清单**（修复后需重新执行）
- 全量 `EXAMGRAPH_TEST_DATABASE_URL=... EXAMGRAPH_PG_TEST=1 pnpm verify`（须 `VERIFY_EXIT=0`）
- `WEB-09` round 2 复核（确认共享基线 `pnpm verify` 绿灯；若修改 `PracticeView.vue` 文案另复跑 `WEB-09 AC3`）

## 六、证据附录

### AC1

**执行命令**

```powershell
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm exec tsx .tmp/workflow/qa-web09.ts ac1
```

**真实输出**（来自 `.tmp/workflow/qa-w09-ac1.log`，退出码 `0`）

```text
=== WEB-09 AC1 ===
{
  "sixResults": [
    {
      "itemId": "qi_sc_e52e05b8",
      "answer": "B",
      "status": 200,
      "response": {
        "correct": true,
        "explanation": "IPv4 共 32 位，32-24=8 位主机位。"
      }
    },
    {
      "itemId": "qi_tf_e52e05b8",
      "answer": "false",
      "status": 200,
      "response": {
        "correct": false,
        "explanation": "LPM 选择掩码长度最大的匹配项。"
      }
    },
    {
      "itemId": "qi_num_e52e05b8",
      "answer": "62.4",
      "status": 200,
      "response": {
        "correct": true,
        "explanation": "2^(32-26) - 2 = 62。"
      }
    },
    {
      "itemId": "qi_sc_e52e05b8",
      "answer": "A",
      "status": 200,
      "response": {
        "correct": false,
        "explanation": "IPv4 共 32 位，32-24=8 位主机位。"
      }
    },
    {
      "itemId": "qi_tf_e52e05b8",
      "answer": "true",
      "status": 200,
      "response": {
        "correct": true,
        "explanation": "LPM 选择掩码长度最大的匹配项。"
      }
    },
    {
      "itemId": "qi_num_e52e05b8",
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

**判定**：`PASS`（三种题型各答对错一次共 6 次结果全部准确，含数值容差边界 `62.4` 对、`63.0` 错，三级 `trustTier` 标签均正常展示）。

### AC2

**执行命令**

```powershell
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm exec tsx .tmp/workflow/qa-web09.ts ac2
```

**真实输出**（来自 `.tmp/workflow/qa-w09-ac2.log`，退出码 `0`）

```text
=== WEB-09 AC2 ===
{
  "gradeCallCount": 3,
  "gradeCalls": [
    {
      "rawBody": "{\"itemId\":\"qi_sc_964738d0\",\"answer\":\"B\"}",
      "parsedKeys": [
        "answer",
        "itemId"
      ]
    },
    {
      "rawBody": "{\"itemId\":\"qi_tf_964738d0\",\"answer\":\"true\"}",
      "parsedKeys": [
        "answer",
        "itemId"
      ]
    },
    {
      "rawBody": "{\"itemId\":\"qi_num_964738d0\",\"answer\":\"62\"}",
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

**判定**：`PASS`（所有判分请求体严格只含 `itemId` 与 `answer`，答前取题投影零泄露答案键/解析/容差）。

### AC3

**执行命令**

```powershell
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm exec tsx .tmp/workflow/qa-web09.ts ac3
```

**真实输出**（来自 `.tmp/workflow/qa-w09-ac3.log`，退出码 `0`）

```text
=== WEB-09 AC3 ===
{
  "group1_2of3_from_0_6": {
    "expectedP": 0.62,
    "apiDone": [
      "n_prac_d986967f"
    ],
    "apiNodeState": {
      "p": 0.62,
      "source": "completed",
      "updatedAt": "2026-12-22T08:29:42.341Z"
    },
    "dbNodeState": [
      {
        "node_id": "n_prac_d986967f",
        "p": 0.62,
        "source": "completed"
      }
    ],
    "practiceEvents": [
      {
        "node_id": "n_prac_d986967f",
        "mode": "practice",
        "action": "practice"
      }
    ],
    "banner": "随堂正确率 67%（2/3）， 掌握度已更新为 0.62 （原 0.60，已保留完成状态）  重做本组"
  },
  "group2_cap_3of3_from_0_98": {
    "expectedP": 0.95,
    "apiDone": [
      "n_prac_1524d89b"
    ],
    "apiNodeState": {
      "p": 0.95,
      "source": "completed",
      "updatedAt": "2026-12-22T08:29:43.510Z"
    },
    "dbNodeState": [
      {
        "node_id": "n_prac_1524d89b",
        "p": 0.95,
        "source": "completed"
      }
    ],
    "practiceEvents": [
      {
        "node_id": "n_prac_1524d89b",
        "mode": "practice",
        "action": "practice"
      }
    ]
  },
  "group3_notDone_0of3_from_0_6": {
    "expectedP": 0.42,
    "dbNodeState": [
      {
        "node_id": "n_prac_5ff0af04",
        "p": 0.42,
        "source": "default"
      }
    ],
    "banner": "随堂正确率 0%（0/3）， 掌握度已更新为 0.42 （原 0.60，已保留完成状态）  重做本组"
  }
}
```

**判定**：`PASS`（两组已完成节点预期与服务端 `GET /state` / Postgres `user_node_state` 完全一致，`done` 未被移出，`learning_events` 均落库 `practice`；第 3 组未完成节点数学正确但文案有非阻塞提示瑕疵，见 §三）。

### 额外核验（跳过/失败自检、`addSelfcheckFailed` 保留旧行、`dry-run`、非法 `nodeId`、L0 开放自检）

**执行命令**

```powershell
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm exec tsx .tmp/workflow/qa-web09.ts extra
```

**真实输出**（来自 `.tmp/workflow/qa-w09-extra.log`，退出码 `0`）

```text
=== WEB-09 EXTRA ===
{
  "openSelfcheckText": "开放自检（不判分 · L0 口头自查）以下开放问题用于费曼式自查，不调用判分接口，也不修改掌握度。什么是前缀长度？为什么可用主机要减二？特殊掩码 /32 表示什么？",
  "gradeAfterOpen": 0,
  "gradeAfterSkip": 0,
  "afterSkip": {
    "done": [
      "n_prac_4edd6f0f"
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
        "node_id": "n_other_4edd6f0f",
        "kind": "selfcheck_failed"
      },
      {
        "node_id": "n_prac_4edd6f0f",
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

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| 基线 21 文件 SHA-256 与 `BUNDLE_SHA256` | PASS | 引用 [`qa_reports/WEB-08-round1.md`](WEB-08-round1.md) §七 / §7.5 |
| `pnpm schema:check` | PASS | 引用 [`qa_reports/WEB-08-round1.md`](WEB-08-round1.md) §7.1（exit `0`） |
| `EXAMGRAPH_PG_TEST=1 pnpm verify` | **FAIL** | 引用 [`qa_reports/WEB-08-round1.md`](WEB-08-round1.md) §7.2（`api02.integration.test.ts:573:24` `Unhandled Rejection`，`VERIFY_EXIT=1`） |
| 独立补跑 `check:boundaries` / `check:strict` / `check:strict --negative` / 根 `vitest run` | PASS | 引用 [`qa_reports/WEB-08-round1.md`](WEB-08-round1.md) §7.3 |
| `pnpm --filter @examgraph/web build` 与 `test:e2e` | PASS | 引用 [`qa_reports/WEB-08-round1.md`](WEB-08-round1.md) §7.4 |
| 本 feature 公开契约（`addSelfcheckFailed` 向后兼容、不删历史行、未改 schema/DB 枚举） | PASS | 见 §六额外核验与 [`qa_reports/WEB-08-round1.md`](WEB-08-round1.md) §七 |
| 无密钥入库 | PASS | 引用 [`qa_reports/WEB-08-round1.md`](WEB-08-round1.md) §7.5（`SECRET_HITS=0`） |
| `WEB-07` P2 真实栈去重回归（默认 60/min） | PASS | 引用 [`qa_reports/WEB-08-round1.md`](WEB-08-round1.md) §7.6 |

## 八、规格疑问（可选）

- 疑问：无阻塞性规格冲突。

## 九、结论摘要

`WEB-09` 的三条验收项（`AC1`–`AC3`）以及 `trustTier` 展示、自检跳过/失败重排、`addSelfcheckFailed` 跨会话增量保留、`dry-run` 零写入、非法 `nodeId` `400`、L0 开放自检不判分均在真实 Fastify + Postgres + Chromium 下实测通过。因共享基线的 `EXAMGRAPH_PG_TEST=1 pnpm verify` 在 `apps/api/src/api02.integration.test.ts:573:24` 触发 `Unhandled Rejection: LLM_TEMP_FAILURE` 退出码 `1`，按批次总判定规则判 **`FAIL`**。修复该测试同步竞态并重跑全量 `pnpm verify` 后开 round 2 复核即可（另附 `PracticeView.vue:264` 未完成节点文案观察）。
