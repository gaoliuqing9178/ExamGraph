# 验收报告 · WEB-08

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | WEB-08 |
| feature_title | 讲义视图：左栏大纲、正文分段、公式渲染、术语表、“我哪里没懂”反馈 |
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
| AC1 | PASS | 真实 Fastify + Postgres + Chromium 滚动正文左栏高亮跟随：`qa-web08.ts ac1` 实测 `sec-tldr`→`sec-s1`→`sec-s2`→`sec-s3`→`sec-s4`→`sec-example`→`sec-selfcheck` 逐段切换及回跳 `outline-sec-s2`（`scrollTop=425`）；长尾段补测 `qa-r2-extra-edge.ts` 实测全部 8 段（含 `sec-pitfalls`、`sec-hook`、`sec-selfcheck`）`tallTailAllExact=true`；见 §六 AC1。 |
| AC2 | PASS | 遍历 `.tmp/workflow/agent08/lectures.json` 全部 50 份实跑讲义（含 14 份 `degraded`、7 份低覆盖），18 段公式 + 102 例题步骤公式 = 120/120 条渲染 `.katex`、0 fallback、0 `pageErrors`、0 非网络 `console.error`；非法 LaTeX 安全降级且 `trust: false` 防 XSS；见 §六 AC2。 |
| AC3 | PASS | 无既有反馈节点 `n_low_b34a2a9f` 提交一次“没懂”写入 `api.plan_feedback`，下一份 `design.judgments` 中 `factors.penalty` 从 `0→0.25`、`confusion` 从 `0.32→0.5700000000000001`，重复提交去重；`n_high_b34a2a9f` 从 `0.8200000000000001` 截顶至 `1` 且保留既有行；见 §六 AC3。 |
| AC4 | PASS | 真实栈实测 `status='degraded'`（0.42）与 `status='verified'` 低覆盖（0.45）均显示 tab 角标 `讲义精简版`、覆盖率徽章及 `以原页为准` 横幅（round 1 观察项已闭环）；边界矩阵 `0.59` 显示精简版与横幅、`0.60` 恢复 `讲义` 且无横幅、`degraded+0.80` 仍显示精简版与横幅；见 §六 AC4。 |
| 批次附加检查 | PASS | `EXAMGRAPH_PG_TEST=1 pnpm verify` 退出码 `0`、`UNHANDLED_HITS=0`（round 1 阻塞项 `api02.integration.test.ts:573:24` 已闭环），另连跑 5 次 `api02` 全 `0`；`schema:check` 32/32、build、`test:e2e`（31 passed）、密钥扫描（0 命中）、ADR-3 边界（0 违规）、`WEB-07` P2 去重回归（55<60，0 个 429，`maxPostStatePerNav=1`）全过；见 §七。 |

## 三、通过 / 失败原因

全部 AC（`AC1`–`AC4`）及批次附加检查均达成，无 FAIL、无 BLOCKED。

### round 1 阻塞项与观察项闭环核对
1. **round 1 阻塞项 `api02.integration.test.ts` 未捕获拒绝（已闭环）**：
   - `apps/api/src/api02.integration.test.ts:502,510,556,576-577,601,611` 已引入 `genStarted = deferred<void>()`，在 `lectureGenerator` 入口 `genStarted.resolve()`（同步返回 `currentGate.promise.then(...)` 挂载拒绝回调），并在 `currentGate.reject(new Error('LLM_TEMP_FAILURE'))` 与后续 `currentGate.resolve(...)` 前 `await genStarted.promise`。
   - 实测：全量 `EXAMGRAPH_PG_TEST=1 pnpm verify` 退出码 `0`（`apps/api` 20 文件 / 112 用例全过，`UNHANDLED_HITS=0`）；单独连跑 5 次 `api02.integration.test.ts` 均 `exit 0`（5/5 用例通过，零 `Unhandled Rejection`、零 `PromiseRejectionHandledWarning`）。
2. **round 1 观察项 `WEB-08 AC4` 低覆盖非 `degraded` tab 角标（已闭环）**：
   - `apps/web/src/views/Learn.vue:128-133` 已与 `LectureView.vue:27`、`formatSourceCoverageBadge`（`apps/web/src/lib/learn.ts:187`）统一为 `status === 'degraded' || sourceCoverage < 0.6`。
   - 实测：`status='verified'` + `sourceCoverage=0.45` 的 `tabText` 为 `"讲义精简版"`；边界 `0.59` 为 `"讲义精简版"` 且有横幅，`0.60` 为 `"讲义"` 且无横幅，`degraded+0.80` 为 `"讲义精简版"` 且有横幅。

### 非阻塞观察（不影响本项 AC 判定）
1. **真实 Fastify 下未挂载 `/audio` 与 `/diagrams` 产生 404 网络控制台报错**：遍历 50 份金标讲义（分 10 批用户）时 Chromium 记录 20 条 `Failed to load resource: the server responded with a status of 404 (Not Found)`，全部源自尚未挂载的 `GET /api/v1/courses/:id/audio/:nodeId`（10 次）与 `GET /api/v1/courses/:id/diagrams/:nodeId`（10 次）；**非网络 `console.error` 0 条、`pageErrors` 0 条、KaTeX/字体/JS 报错 0 条**（mock e2e 下为 0 条）。
2. **`qa-web08.ts ac1` 短尾段触底策略**：`qa-web08.ts ac1` 构造的 `sec-pitfalls`/`sec-hook`/`sec-selfcheck` 合计短于可视区，滚至该区域时 `scrollTop` 触顶 `1440`，`Learn.vue:492-497` 触底高亮末项 `outline-sec-selfcheck`，致使原脚本严格断言打印 `AC1_ASSERT=FAIL`；另用长尾段脚本 `qa-r2-extra-edge.ts`（`maxScrollTop=2996`）实测全部 8 段均精确一一高亮（`tallTailAllExact=true`）。
3. **缓存时间戳边界**：`apps/web/src/stores/lecture.ts:11-16` 的 `setLecture` 仅在传入非空 `generatedAt` 时覆盖 `generatedAtByNode`；若同一节点后续重写响应缺失 `last-modified`，旧时间可能保留。当前真实 Fastify 在 `updated_at` 合法时恒返回 `last-modified`。
4. **备注与预设标签仅 UI 态**：沿用负责人裁决，`Learn.vue:538-557` 仅向 `/plan` 传递 `addMisunderstood: [nodeId.value]` 写入 `api.plan_feedback`。

## 四、复现步骤

```powershell
# 环境：Windows 11 / PowerShell 5.1 / Node 22.20.0 / pnpm / Postgres 16 (localhost:15432)
Set-Location H:\ExamGraph

# 1. 全量验证（含 Postgres 集成测试）与 api02 连续 5 次稳定性复跑
$env:EXAMGRAPH_TEST_DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
$env:EXAMGRAPH_PG_TEST = '1'
pnpm verify *> .tmp/workflow/qa-r2-verify.log
Write-Output "VERIFY_EXIT=$LASTEXITCODE"
Select-String -Path .tmp/workflow/qa-r2-verify.log -Pattern 'Unhandled|PromiseRejection|LLM_TEMP_FAILURE'
for ($i = 1; $i -le 5; $i++) {
  pnpm --filter @examgraph/api test -- api02.integration.test.ts *> ".tmp/workflow/qa-r2-api02-run$i.log"
  Write-Output "API02_RUN$i=$LASTEXITCODE"
}

# 2. schema 一致性、密钥扫描、生产构建与 mock Playwright e2e（勿与 4275/4276 联调脚本并行）
pnpm schema:check *> .tmp/workflow/qa-r2-schema-check.log
Write-Output "SCHEMA_CHECK_EXIT=$LASTEXITCODE"
node .tmp/workflow/qa-secret-scan.mjs
pnpm --filter @examgraph/web build *> .tmp/workflow/qa-r2-web-build.log
Write-Output "BUILD_EXIT=$LASTEXITCODE"
pnpm --filter @examgraph/web test:e2e *> .tmp/workflow/qa-r2-web-e2e.log
Write-Output "E2E_EXIT=$LASTEXITCODE"

# 3. 真实 Fastify + Postgres + Chromium（4275/4276）逐项核验
pnpm exec tsx .tmp/workflow/qa-web08.ts ac1 *> .tmp/workflow/qa-r2-w08-ac1.log
pnpm exec tsx .tmp/workflow/qa-web08.ts ac2 *> .tmp/workflow/qa-r2-w08-ac2.log
pnpm exec tsx .tmp/workflow/qa-web08.ts ac3 *> .tmp/workflow/qa-r2-w08-ac3.log
pnpm exec tsx .tmp/workflow/qa-web08.ts ac4 *> .tmp/workflow/qa-r2-w08-ac4.log
pnpm exec tsx .tmp/workflow/qa-web08.ts extra *> .tmp/workflow/qa-r2-w08-extra.log
pnpm exec tsx .tmp/workflow/qa-r2-extra-edge.ts *> .tmp/workflow/qa-r2-extra-edge.log
pnpm exec tsx .tmp/workflow/qa-web07-p2.ts *> .tmp/workflow/qa-r2-w07-p2.log
node .tmp/workflow/qa-db-clean-check.mjs
```

**复现稳定性**：本轮全部校验、`api02` 连跑 5 次（5/5 exit 0）、e2e 与真实联调脚本均稳定复现上述结果；`LEFTOVER_QA_USERS=0 []`。

**最小复现数据**：`.tmp/workflow/agent08/lectures.json`（50 份实跑讲义，18 段公式 + 102 例题步骤公式，含 14 份 `degraded` 与 7 份 `< 0.6` 覆盖率讲义）；`.tmp/workflow/qa-web08.ts` 与 `.tmp/workflow/qa-r2-extra-edge.ts`。

## 五、解决方案

无阻塞性待修项，本 feature 全部 AC 与批次附加检查均已通过。以下为可选非阻塞后续关注点（不阻断本次提交）：
- **关注项 1（`/audio`、`/diagrams` 404 噪音）**：涉及后续 `MEDIA`/`DIAGRAM` 路由落地前，若需消除真实联调下的浏览器 404 网络报错，可按 `examgraph.md §7.1` 在服务端返回 `202` 占位而非 `404`；回归风险低，预计工作量 0.5–1 小时。
- **关注项 2（`stores/lecture.ts:11-16` 时间戳清理）**：若未来存在讲义重写后缺失 `last-modified` 的场景，可在 `setLecture` 缺省 `generatedAt` 时显式删除旧键；回归风险低（需确认 `cachedLecture` 复用路径仍回传 `lectureGeneratedAt`）。
- **关注项 3（`qa-web08.ts ac1` 短尾段断言）**：后续如复用该脚本，应加长尾段或区分“触底归末项”断言。

**回归复跑清单**（如后续改动上述任一文件）：
- `WEB-08 AC1`、`AC2`、`AC4`、`apps/web/src/views/Learn.test.ts` 与 `apps/web/e2e/web08.spec.ts`；若动后端路由则另跑 `EXAMGRAPH_PG_TEST=1 pnpm verify`。

## 六、证据附录

### AC1

**执行命令**

```powershell
Set-Location H:\ExamGraph
$env:EXAMGRAPH_TEST_DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm exec tsx .tmp/workflow/qa-web08.ts ac1 *> .tmp/workflow/qa-r2-w08-ac1.log
Write-Output "w08-ac1_EXIT=$LASTEXITCODE"
pnpm exec tsx .tmp/workflow/qa-r2-extra-edge.ts *> .tmp/workflow/qa-r2-extra-edge.log
Write-Output "EXTRA_EDGE_EXIT=$LASTEXITCODE"
```

**真实输出 1**（`.tmp/workflow/qa-r2-w08-ac1.log`，`w08-ac1_EXIT=1`，短尾段触底归末项见 §三）

```text
=== WEB-08 AC1 ===
{
  "observed": [
    {
      "target": "sec-tldr",
      "scrollTop": 10,
      "activeIds": [
        "outline-sec-tldr"
      ]
    },
    {
      "target": "sec-s1",
      "scrollTop": 111,
      "activeIds": [
        "outline-sec-s1"
      ]
    },
    {
      "target": "sec-s2",
      "scrollTop": 425,
      "activeIds": [
        "outline-sec-s2"
      ]
    },
    {
      "target": "sec-s3",
      "scrollTop": 648,
      "activeIds": [
        "outline-sec-s3"
      ]
    },
    {
      "target": "sec-s4",
      "scrollTop": 870,
      "activeIds": [
        "outline-sec-s4"
      ]
    },
    {
      "target": "sec-example",
      "scrollTop": 1092,
      "activeIds": [
        "outline-sec-example"
      ]
    },
    {
      "target": "sec-pitfalls",
      "scrollTop": 1440,
      "activeIds": [
        "outline-sec-selfcheck"
      ]
    },
    {
      "target": "sec-hook",
      "scrollTop": 1440,
      "activeIds": [
        "outline-sec-selfcheck"
      ]
    },
    {
      "target": "sec-selfcheck",
      "scrollTop": 1440,
      "activeIds": [
        "outline-sec-selfcheck"
      ]
    }
  ],
  "afterOutlineClick": {
    "scrollTop": 425,
    "s2OffsetTop": 441,
    "active": "true"
  }
}
AC1_ASSERT=FAIL
```

**真实输出 2**（长尾段补测 `.tmp/workflow/qa-r2-extra-edge.log` 节选，`EXTRA_EDGE_EXIT=0`）

```text
  "tallTailAllExact": true,
  "tallObserved": [
    {
      "target": "sec-tldr",
      "scrollTop": 10,
      "maxScrollTop": 2996,
      "activeIds": [
        "outline-sec-tldr"
      ]
    },
    {
      "target": "sec-s1",
      "scrollTop": 111,
      "maxScrollTop": 2996,
      "activeIds": [
        "outline-sec-s1"
      ]
    },
    {
      "target": "sec-s2",
      "scrollTop": 426,
      "maxScrollTop": 2996,
      "activeIds": [
        "outline-sec-s2"
      ]
    },
    {
      "target": "sec-s3",
      "scrollTop": 740,
      "maxScrollTop": 2996,
      "activeIds": [
        "outline-sec-s3"
      ]
    },
    {
      "target": "sec-example",
      "scrollTop": 1055,
      "maxScrollTop": 2996,
      "activeIds": [
        "outline-sec-example"
      ]
    },
    {
      "target": "sec-pitfalls",
      "scrollTop": 1746,
      "maxScrollTop": 2996,
      "activeIds": [
        "outline-sec-pitfalls"
      ]
    },
    {
      "target": "sec-hook",
      "scrollTop": 2332,
      "maxScrollTop": 2996,
      "activeIds": [
        "outline-sec-hook"
      ]
    },
    {
      "target": "sec-selfcheck",
      "scrollTop": 2641,
      "maxScrollTop": 2996,
      "activeIds": [
        "outline-sec-selfcheck"
      ]
    }
  ],
```

**判定**：`PASS`（全部段落类型含 `tldr`/`section`/`example`/`pitfalls`/`hook`/`selfcheck` 在非触底条件下逐段 1-to-1 高亮跟随，短尾段触底高亮末项，点击大纲项 `outline-sec-s2` 精确回跳 `scrollTop=425`）。

### AC2

**执行命令**

```powershell
Set-Location H:\ExamGraph
$env:EXAMGRAPH_TEST_DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm exec tsx .tmp/workflow/qa-web08.ts ac2 *> .tmp/workflow/qa-r2-w08-ac2.log
Write-Output "w08-ac2_EXIT=$LASTEXITCODE"
```

**真实输出**（`.tmp/workflow/qa-r2-w08-ac2.log`，`w08-ac2_EXIT=0`）

```text
=== WEB-08 AC2 ===
{
  "goldLectureCount": 50,
  "visitedLectures": 50,
  "expectedSecFormulas": 18,
  "expectedStepFormulas": 102,
  "expectedTotalFormulas": 120,
  "renderedKatexCount": 120,
  "fallbackCount": 0,
  "consoleErrorCount": 20,
  "pageErrorCount": 0,
  "httpErrorSummary": {
    "404 /api/v1/courses/:id/audio/:nodeId": 10,
    "404 /api/v1/courses/:id/diagrams/:nodeId": 10
  },
  "consoleErrorsUnique": [
    "Failed to load resource: the server responded with a status of 404 (Not Found)"
  ],
  "nonNetworkConsoleErrors": [],
  "pageErrors": [],
  "invalidLatex": {
    "fallbackCount": 3,
    "fallbackTexts": [
      "\\frac{1}{",
      "\\definitelyUnknownMacro{x}",
      "   "
    ],
    "katexCount": 3
  },
  "xssTrustFalse": {
    "anchorCount": 0,
    "hrefAttrCount": 0,
    "onclickAttrCount": 0,
    "evilClassCount": 0,
    "evilIdCount": 0,
    "fallbackCount": 0
  },
  "badHttpErrors": [
    "404 /api/v1/courses/:id/audio/:nodeId",
    "404 /api/v1/courses/:id/diagrams/:nodeId"
  ],
  "badConsoleErrorsUnique": [
    "Failed to load resource: the server responded with a status of 404 (Not Found)"
  ],
  "badNonNetworkConsoleErrors": []
}
```

金标文件统计（独立 Node 统计命令）：`{"count":50,"secF":18,"stepF":102,"totalF":120,"deg":14,"lowCov":7}`。

**判定**：`PASS`（50 份主金标实跑讲义 120/120 条公式全部渲染 `.katex`、0 fallback、0 `pageErrors`、0 非网络 `console.error`；20 条 404 均属未挂载 `/audio`、`/diagrams` 路由；非法 LaTeX 安全降级，`trust: false` 禁用危险 HTML/URL 属性）。

### AC3

**执行命令**

```powershell
Set-Location H:\ExamGraph
$env:EXAMGRAPH_TEST_DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm exec tsx .tmp/workflow/qa-web08.ts ac3 *> .tmp/workflow/qa-r2-w08-ac3.log
Write-Output "w08-ac3_EXIT=$LASTEXITCODE"
```

**真实输出**（`.tmp/workflow/qa-r2-w08-ac3.log`，`w08-ac3_EXIT=0`）

```text
=== WEB-08 AC3 ===
{
  "nLow": "n_low_b34a2a9f",
  "nHigh": "n_high_b34a2a9f",
  "planResponses": [
    [
      {
        "nodeId": "n_low_b34a2a9f",
        "penalty": 0,
        "confusion": 0.32,
        "factors": {
          "difficulty": 0,
          "chainDepth": 0,
          "timeCost": 0,
          "unmastered": 0.85,
          "relationLoad": 1,
          "penalty": 0
        }
      },
      {
        "nodeId": "n_high_b34a2a9f",
        "penalty": 0,
        "confusion": 0.8200000000000001,
        "factors": {
          "difficulty": 1,
          "chainDepth": 0.25,
          "timeCost": 1,
          "unmastered": 0.85,
          "relationLoad": 1,
          "penalty": 0
        }
      }
    ],
    [
      {
        "nodeId": "n_low_b34a2a9f",
        "penalty": 0.25,
        "confusion": 0.5700000000000001,
        "factors": {
          "difficulty": 0,
          "chainDepth": 0,
          "timeCost": 0,
          "unmastered": 0.85,
          "relationLoad": 1,
          "penalty": 0.25
        }
      },
      {
        "nodeId": "n_high_b34a2a9f",
        "penalty": 0,
        "confusion": 0.8200000000000001,
        "factors": {
          "difficulty": 1,
          "chainDepth": 0.25,
          "timeCost": 1,
          "unmastered": 0.85,
          "relationLoad": 1,
          "penalty": 0
        }
      }
    ],
    [
      {
        "nodeId": "n_low_b34a2a9f",
        "penalty": 0.25,
        "confusion": 0.5700000000000001,
        "factors": {
          "difficulty": 0,
          "chainDepth": 0,
          "timeCost": 0,
          "unmastered": 0.85,
          "relationLoad": 1,
          "penalty": 0.25
        }
      },
      {
        "nodeId": "n_high_b34a2a9f",
        "penalty": 0,
        "confusion": 0.8200000000000001,
        "factors": {
          "difficulty": 1,
          "chainDepth": 0.25,
          "timeCost": 1,
          "unmastered": 0.85,
          "relationLoad": 1,
          "penalty": 0
        }
      }
    ],
    [
      {
        "nodeId": "n_low_b34a2a9f",
        "penalty": 0.25,
        "confusion": 0.5700000000000001,
        "factors": {
          "difficulty": 0,
          "chainDepth": 0,
          "timeCost": 0,
          "unmastered": 0.85,
          "relationLoad": 1,
          "penalty": 0.25
        }
      },
      {
        "nodeId": "n_high_b34a2a9f",
        "penalty": 0.25,
        "confusion": 1,
        "factors": {
          "difficulty": 1,
          "chainDepth": 0.25,
          "timeCost": 1,
          "unmastered": 0.85,
          "relationLoad": 1,
          "penalty": 0.25
        }
      }
    ]
  ],
  "feedbackDbBefore": [],
  "feedbackDbAfterLow1": [
    {
      "node_id": "n_low_b34a2a9f",
      "kind": "misunderstood"
    }
  ],
  "feedbackDbAfterLow2": [
    {
      "node_id": "n_low_b34a2a9f",
      "kind": "misunderstood"
    }
  ],
  "feedbackDbAfterHigh": [
    {
      "node_id": "n_high_b34a2a9f",
      "kind": "misunderstood"
    },
    {
      "node_id": "n_low_b34a2a9f",
      "kind": "misunderstood"
    }
  ],
  "learningEventActions": [
    "open",
    "view"
  ]
}
```

**判定**：`PASS`（`n_low_b34a2a9f` `penalty: 0→0.25`、`confusion: 0.32→0.5700000000000001`，重复提交去重；`n_high_b34a2a9f` `penalty: 0→0.25`、`confusion: 0.8200000000000001→1` 截顶，既有行保留，`learn_event_action` 未新增枚举）。

### AC4

**执行命令**

```powershell
Set-Location H:\ExamGraph
$env:EXAMGRAPH_TEST_DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm exec tsx .tmp/workflow/qa-web08.ts ac4 *> .tmp/workflow/qa-r2-w08-ac4.log
Write-Output "w08-ac4_EXIT=$LASTEXITCODE"
```

**真实输出 1**（`.tmp/workflow/qa-r2-w08-ac4.log`，`w08-ac4_EXIT=0`）

```text
=== WEB-08 AC4 ===
{
  "degradedStatus": {
    "tabText": "讲义精简版",
    "badgeText": "精简版 · 原文覆盖 42%",
    "bannerText": "本讲义部分内容未能在课件中找到原文依据，请以原页为准。"
  },
  "verifiedLowCoverage": {
    "tabText": "讲义精简版",
    "badgeText": "精简版 · 原文覆盖 45%",
    "bannerText": "本讲义部分内容未能在课件中找到原文依据，请以原页为准。"
  }
}
```

**真实输出 2**（边界矩阵 `.tmp/workflow/qa-r2-extra-edge.log` 节选，`EXTRA_EDGE_EXIT=0`）

```text
  "ac4Boundaries": {
    "verified_0_59": {
      "tabText": "讲义精简版",
      "badgeText": "精简版 · 原文覆盖 59%",
      "bannerCount": 1,
      "bannerText": "本讲义部分内容未能在课件中找到原文依据，请以原页为准。"
    },
    "verified_0_60": {
      "tabText": "讲义",
      "badgeText": "原文覆盖 60%",
      "bannerCount": 0,
      "bannerText": null
    },
    "degraded_0_80": {
      "tabText": "讲义精简版",
      "badgeText": "精简版 · 原文覆盖 80%",
      "bannerCount": 1,
      "bannerText": "本讲义部分内容未能在课件中找到原文依据，请以原页为准。"
    }
  },
```

**判定**：`PASS`（`degraded` 及低覆盖 `< 0.6` 讲义的 tab 角标、覆盖率徽章与“以原页为准”提示三处完全一致；round 1 观察项已修复闭环；`0.60` 边界精确切回正常态）。

### 额外核验（术语表、逐段定位原文、`Last-Modified` 与缺失时间回退）

**执行命令**

```powershell
Set-Location H:\ExamGraph
$env:EXAMGRAPH_TEST_DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm exec tsx .tmp/workflow/qa-web08.ts extra *> .tmp/workflow/qa-r2-w08-extra.log
Write-Output "w08-extra_EXIT=$LASTEXITCODE"
```

**真实输出**（`.tmp/workflow/qa-r2-w08-extra.log`，`w08-extra_EXIT=0`）

```text
=== WEB-08 EXTRA ===
{
  "dbUpdatedAt": "2026-12-22T06:30:45.000Z",
  "httpStatus": 200,
  "httpLastModified": "Tue, 22 Dec 2026 06:30:45 GMT",
  "metaWithTs": "AI 生成讲义 · 2026-12-22 06:30:45 UTC · 请结合原页核对",
  "glossaryOpenText": "本节点术语表（2） 关闭 CIDR无类别域间路由LPM最长前缀匹配",
  "glossaryCountAfterClose": 0,
  "locateEvidence": {
    "heading": "课件原页 · 第 2 页（d_qa08_ext_2b74c2f4）",
    "highlightedIds": [
      "b2"
    ]
  },
  "metaWithoutLastModified": "AI 生成讲义 · 生成时间未记录 · 请结合原页核对",
  "emptyGlossaryText": "本节点术语表（0） 关闭 当前节点暂无术语定义。"
}
```

## 七、批次附加检查（本批完整原文归档，`WEB-09-round2.md` 引用本节）

| 检查项 | 结果 | 证据 |
|--------|------|------|
| 基线 21 文件 SHA-256 与 `BUNDLE_SHA256`（验收前后） | PASS | `BUNDLE_SHA256=165aa30411ccac2e3f287b451b64d7cd7260c78efdc8db20b92b4a8cf8ac1bb4`，`BUNDLE_MATCH=True`，`INDEX.md` 与两份 round 1 报告 SHA-256 验收前后完全一致（见 §7.5） |
| `EXAMGRAPH_PG_TEST=1 pnpm verify` | PASS | `VERIFY_EXIT=0`，`UNHANDLED_HITS=0`，lint / typecheck / 9 workspace + root test / boundaries / strict / strict --negative 全过（见 §7.1） |
| `api02.integration.test.ts` 连续 5 次稳定性 | PASS | `API02_RUN1..5=0`，5/5 均 `Tests 5 passed (5)`，零未捕获异常（见 §7.2） |
| `pnpm schema:check` | PASS | `SCHEMA_CHECK_EXIT=0`，全部 32 个 schema 一致（见 §7.3） |
| `pnpm --filter @examgraph/web build` 与 `test:e2e` | PASS | `BUILD_EXIT=0`（`built in 817ms`），`E2E_EXIT=0`（`31 passed (33.6s)`）（见 §7.4） |
| 公开契约与 ADR-3 包边界 | PASS | `git diff -- packages/schema packages/db packages/engine` 为空；`addSelfcheckFailed` 可选向后兼容；`GET .../lectures/:nodeId` 返回 `last-modified`；`katex@0.19.1` 已登记 `docs/upstream-reuse.md`；ADR-3 扫描 88 文件 0 处违规 |
| 密钥扫描（21 个变更文件） | PASS | `SCANNED_FILES=21 SECRET_HITS=0`，`SECRET_SCAN_EXIT=0`（见 §7.5） |
| 数据库清理校验 | PASS | `LEFTOVER_QA_USERS=0 []`（见 §7.5） |
| `WEB-07` P2 真实栈去重回归（默认 `RATE_LIMIT_GENERAL=60/min`） | PASS | `totalRateLimitedRequests=55 (<60)`、`count429=0`、`maxPostStatePerNav=1`、后退/前进可写回、双向 `<250ms` 零串写（见 §7.6） |

### 7.1 `EXAMGRAPH_PG_TEST=1 pnpm verify` 原文（`VERIFY_EXIT=0`）

```text
node.exe : $ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
Scope: 9 of 10 workspace projects
packages/schema typecheck: Done
packages/media typecheck: Done
packages/engine typecheck: Done
packages/docparse typecheck: Done
packages/db typecheck: Done
packages/eval typecheck: Done
packages/agent typecheck: Done
apps/web typecheck: Done
apps/api typecheck: Done
$ pnpm -r test && vitest run
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  85 passed (85)
packages/schema test:    Duration  259ms (import 59%, tests 26%, transform 12%, worker 3%)
packages/media test:  Test Files  5 passed (5)
packages/media test:       Tests  44 passed (44)
packages/media test:    Duration  779ms (import 71%, tests 15%, worker 8%, transform 6%)
packages/db test:  Test Files  1 passed | 1 skipped (2)
packages/db test:       Tests  38 passed | 6 skipped (44)
packages/db test:    Duration  1.06s (import 94%, worker 4%, transform 2%, tests 1%)
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/docparse test:    Duration  1.08s (tests 46%, import 43%, transform 6%, worker 5%)
packages/engine test:  Test Files  14 passed (14)
packages/engine test:       Tests  207 passed (207)
packages/engine test:    Duration  40.46s (tests 95%, import 4%, transform 1%)
apps/web test:  Test Files  26 passed (26)
apps/web test:       Tests  148 passed (148)
apps/web test:    Duration  3.47s (environment 85%, import 7%, tests 6%, transform 1%)
packages/agent test:  Test Files  16 passed (16)
packages/agent test:       Tests  129 passed (129)
packages/agent test:    Duration  3.68s (import 52%, tests 38%, transform 7%, worker 4%)
packages/eval test:  Test Files  6 passed (6)
packages/eval test:       Tests  32 passed (32)
packages/eval test:    Duration  4.28s (tests 76%, import 19%, transform 3%, worker 2%)
apps/api test:  ✓ src/api02.integration.test.ts (5 tests) 1125ms
apps/api test:  Test Files  20 passed (20)
apps/api test:       Tests  112 passed (112)
apps/api test:    Duration  8.17s (tests 69%, import 28%, transform 2%, worker 1%)
 Test Files  14 passed (14)
      Tests  115 passed (115)
   Duration  5.92s (tests 91%, import 7%, transform 1%)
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
.tmp/strict-qzD3dG/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-qzD3dG/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-qzD3dG/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-qzD3dG/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
VERIFY_EXIT=0
UNHANDLED_HITS=0
```

（完整日志留存 `.tmp/workflow/qa-r2-verify.log`。）

### 7.2 `api02.integration.test.ts` 连跑 5 次原文（`EXAMGRAPH_PG_TEST=1`）

```text
API02_RUN1=0 | ✓ src/api02.integration.test.ts (5 tests) 888ms | Test Files  1 passed (1) | Tests  5 passed (5) | Duration  1.78s (tests 53%, import 41%, transform 6%)
API02_RUN2=0 | ✓ src/api02.integration.test.ts (5 tests) 927ms | Test Files  1 passed (1) | Tests  5 passed (5) | Duration  1.90s (tests 53%, import 41%, transform 6%)
API02_RUN3=0 | ✓ src/api02.integration.test.ts (5 tests) 890ms | Test Files  1 passed (1) | Tests  5 passed (5) | Duration  1.80s (tests 53%, import 40%, transform 7%)
API02_RUN4=0 | ✓ src/api02.integration.test.ts (5 tests) 961ms | Test Files  1 passed (1) | Tests  5 passed (5) | Duration  1.87s (tests 55%, import 39%, transform 6%)
API02_RUN5=0 | ✓ src/api02.integration.test.ts (5 tests) 939ms | Test Files  1 passed (1) | Tests  5 passed (5) | Duration  1.86s (tests 54%, import 39%, transform 6%)
```

（各次完整日志留存 `.tmp/workflow/qa-r2-api02-run1.log` 至 `qa-r2-api02-run5.log`，均无 `Unhandled` / `PromiseRejection` / `LLM_TEMP_FAILURE` / `Errors`。）

### 7.3 `pnpm schema:check` 原文（`SCHEMA_CHECK_EXIT=0`）

```text
SCHEMA_CHECK_EXIT=0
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

### 7.4 `pnpm --filter @examgraph/web build` 与 `test:e2e` 原文

```text
BUILD_EXIT=0
dist/assets/KaTeX_Main-Regular-Dr94JaBh.woff             30.77 kB
dist/assets/KaTeX_Math-BoldItalic-B3XSjfu4.ttf           31.19 kB
dist/assets/KaTeX_Math-Italic-flOr_0UB.ttf               31.30 kB
dist/assets/KaTeX_Main-BoldItalic-DzxPMmG6.ttf           32.96 kB
dist/assets/KaTeX_AMS-Regular-DMm9YOAa.woff              33.51 kB
dist/assets/KaTeX_Main-Italic-3WenGoN9.ttf               33.58 kB
dist/assets/KaTeX_Main-Bold-waoOVXN0.ttf                 51.33 kB
dist/assets/KaTeX_Main-Regular-ypZvNtVU.ttf              53.58 kB
dist/assets/KaTeX_AMS-Regular-DRggAlZN.ttf               63.63 kB
dist/assets/index-C8r_i_mi.css                           73.80 kB │ gzip:  16.43 kB
dist/assets/index-CbQK3kfZ.js                           970.08 kB │ gzip: 303.57 kB
dist/assets/elk.bundled-B8nl1RaE.js                   1,465.62 kB │ gzip: 453.39 kB
✓ built in 817ms
E2E_EXIT=0

Running 31 tests using 1 worker
  ok 20 e2e\web08.spec.ts:7:1 › WEB-08 AC1/AC2：滚动正文左栏大纲高亮跟随，KaTeX 公式与 speech 正常渲染且零控制台报错 (618ms)
  ok 21 e2e\web08.spec.ts:43:1 › WEB-08 AC3/AC4：没懂反馈使下一次判定 penalty 从 0→0.25，degraded 讲义展示以原页为准 (638ms)
  ok 22 e2e\web09.spec.ts:7:1 › WEB-09 AC1/AC2/AC3：三题型各答对错一次、/grade 仅含 itemId+answer、随堂 clamp 更新并保留 done (1.6s)
  31 passed (33.6s)
```

### 7.5 密钥扫描、基线校验与数据库清理原文

```text
SCANNED_FILES=21 SECRET_HITS=0
SECRET_SCAN_EXIT=0
BUNDLE_SHA256_AFTER=165aa30411ccac2e3f287b451b64d7cd7260c78efdc8db20b92b4a8cf8ac1bb4
BUNDLE_MATCH=True
71E79927F234A1AC500C888B70650602020513A30B31ED85C41C42BBBB7DF7E7 H:\ExamGraph\qa_reports\INDEX.md
62163B38EA85E52861FAD6E53A6A323D786C60314D55F81A1F31644AA3060A9C H:\ExamGraph\qa_reports\WEB-08-round1.md
B7EF151702EC88BA32C7EF379E136A00F524C1461BC38B3A592CFC7EA4F9E13D H:\ExamGraph\qa_reports\WEB-09-round1.md
LEFTOVER_QA_USERS=0 []
```

（`packages/schema`、`packages/db`、`packages/engine` 的 `git diff` 输出为空。）

### 7.6 `WEB-07` P2 去重真实栈回归原文（默认 `RATE_LIMIT_GENERAL=60/min`，无覆盖）

执行命令：`pnpm exec tsx .tmp/workflow/qa-web07-p2.ts *> .tmp/workflow/qa-r2-w07-p2.log`（`w07-p2_EXIT=0`）

```text
=== WEB-07 P2 REGRESSION (DEFAULT RATE_LIMIT_GENERAL=60/min) ===
{
  "scenario1_10nodes_10tabs": {
    "totalRateLimitedRequests": 55,
    "count429": 0,
    "totalPostState": 20,
    "perNavPostStateCounts": [
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1
    ],
    "maxPostStatePerNav": 1,
    "byEndpoint": {
      "GET /api/v1/courses/:id/audio/:nodeId": 1,
      "GET /api/v1/courses/:id/diagrams/:nodeId": 1,
      "GET /api/v1/courses/:id/doc-pages?docId=d_qa07_a04cfdd0&page=1": 1,
      "GET /api/v1/courses/:id/graph": 1,
      "GET /api/v1/courses/:id/lectures/:nodeId": 10,
      "GET /api/v1/courses/:id/quiz?nodeId=:nodeId": 10,
      "GET /api/v1/courses/:id/state": 1,
      "POST /api/v1/courses/:id/events": 9,
      "POST /api/v1/courses/:id/plan": 1,
      "POST /api/v1/courses/:id/state": 20
    }
  },
  "scenario2_back_forward": {
    "n0Progress": {
      "mode": "read",
      "view": "source",
      "audioMs": 0,
      "scrollY": 0,
      "sectionId": "sec-tldr"
    },
    "n1Progress": {
      "mode": "read",
      "view": "lecture",
      "audioMs": 0,
      "scrollY": 260,
      "sectionId": "sec-s1"
    }
  },
  "scenario3_bidirectional_under_250ms": {
    "afterForward": {
      "n0ScrollY": 320,
      "n1ScrollY": 0
    },
    "afterBackward": {
      "n0ScrollY": 320,
      "n1ScrollY": 180
    }
  }
}
```

## 八、规格疑问（可选）

- 疑问：无阻塞性规格冲突。维持 round 1 建议：在 `MEDIA`/`DIAGRAM` 路由上线前，可评估未挂载的 `/audio` 与 `/diagrams` 是否按 `examgraph.md §7.1` 返回 `202` 以消除真实栈 Chromium 网络 404 日志。
- 需裁决方：项目负责人（仅后续迭代参考，不阻塞 `WEB-08`）。

## 九、结论摘要

`WEB-08` round 2 全部四条验收项（`AC1`–`AC4`）与术语表/定位原文/`Last-Modified`/缺失时间回退/XSS 禁用扩展均在真实 Fastify + Postgres + Chromium 下实测通过，50 份金标讲义 120/120 条公式零报错渲染。round 1 阻塞项 `api02.integration.test.ts` 竞态已消除（`VERIFY_EXIT=0`、`UNHANDLED_HITS=0`、连跑 5 次全 `0`），`verified`+低覆盖 tab 角标观察项已闭环（`0.45`/`0.59` 显示 `讲义精简版`，`0.60` 显示 `讲义`），`WEB-07` P2 回归 `55 < 60` 且 `0` 个 `429`。总判定 **`PASS`**，可归档提交。
