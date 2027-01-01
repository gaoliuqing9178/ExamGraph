# 验收报告 · WEB-08

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | WEB-08 |
| feature_title | 讲义视图：左栏大纲、正文分段、公式渲染、术语表、“我哪里没懂”反馈 |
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
| AC1 | PASS | 真实 Chromium 下滚动 `sec-tldr`→`sec-s1`→`sec-s2`→`sec-s3`→`sec-s4`→`sec-example`→`sec-selfcheck` 左栏大纲高亮逐段跟随，点击 `outline-sec-s2` 回跳 `scrollTop=425`；见 §六 AC1（短尾段触底归末项见观察项）。 |
| AC2 | PASS | 真实 Fastify + Postgres + Chromium 遍历 `.tmp/workflow/agent08/lectures.json` 全部 50 份实跑讲义，18 段公式 + 102 例题步骤公式 = 120 条全部渲染 `.katex`、0 fallback、0 `pageErrors`、0 非网络 `console.error`；非法 LaTeX 安全降级且 `trust: false` 防 XSS；见 §六 AC2。 |
| AC3 | PASS | 无既有反馈节点提交一次“没懂”写入 `api.plan_feedback`，`nLow` 下一份 `design.judgments` 的 `factors.penalty` 从 `0→0.25`、`confusion` 从 `0.32→0.57`，重复提交去重；`nHigh` 从 `0.82` 截顶至 `1`；见 §六 AC3。 |
| AC4 | PASS | 真实 Fastify + Postgres 构造 `status='degraded'`（`sourceCoverage=0.42`）讲义，展示 tab 角标 `讲义精简版`、覆盖率徽章 `精简版 · 原文覆盖 42%` 与 `本讲义部分内容未能在课件中找到原文依据，请以原页为准。`；见 §六 AC4。 |
| 批次附加检查 `pnpm verify` | **FAIL** | `EXAMGRAPH_PG_TEST=1 pnpm verify` 在 `apps/api/src/api02.integration.test.ts:573:24` 触发未捕获拒绝 `Error: LLM_TEMP_FAILURE`，`apps/api` 以 exit status 1 终止，阻断 `pnpm verify` 后续阶段；见 §三与 §七。 |

## 三、通过 / 失败原因

### 批次附加检查 `EXAMGRAPH_PG_TEST=1 pnpm verify` 失败（阻塞总判定）
- **期望**：按 `AGENTS.md §4` 与 `qa_template.md` 批次附加检查规则，同一共同基线执行 `EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph' EXAMGRAPH_PG_TEST=1 pnpm verify` 全阶段通过且退出码为 `0`（零 unhandled error）。
- **实际**：`VERIFY_EXIT=1`。`apps/api` 单测阶段 20 个测试文件 / 112 条断言全部通过，但 Vitest 捕获 **1 个 Unhandled Rejection**（`Error: LLM_TEMP_FAILURE`，同时输出 `(node:27016) PromiseRejectionHandledWarning`），导致 `@examgraph/api@0.1.0 test` 以 `Exit status 1` 失败，`pnpm verify` 在此中止（未继续执行根级 `vitest run`、`check:boundaries`、`check:strict`、`check:strict --negative`；本轮另行单独补跑均退出 `0`）。
- **定位**：
  - 测试文件：`apps/api/src/api02.integration.test.ts:553-573`（属于本批 21 个待提交变更文件）——`currentGate = deferred<Lecture>();` 发起 `POST .../rewrite` 与 `GET` 后未等待 `executeRewriteJob` 调用 `generator`（绑定 `.then(...)` 回调），直接调用 `currentGate.reject(new Error('LLM_TEMP_FAILURE'))`；
  - 被测调度路径：`apps/api/src/routes/lectures.ts:462-468`——`executeRewriteJob` 先异步 `await markJobRunning(pool, userId, jobId)`，再调用 `await generator(...)`。在 DB 负载较高时，`currentGate.reject(...)` 早于 `generator` 挂载 rejection handler，触发 Node `Unhandled Rejection`。
- **影响范围**：全量 `pnpm verify` 退出码非零，影响本批 `WEB-08` 与 `WEB-09` 的批次验收总判定；单独连跑 3 次 `api02.integration.test.ts` 均为 exit 0（属并发/DB 时序竞态，依 `qa_template.md §3.1` “跑了但结果不稳定”判 `FAIL`）。
- **严重级别**：P1（CI / `pnpm verify` 偶发红灯，且涉及本批变更文件）。

### 非阻塞观察（不影响本项 AC 判定）
1. **AC1 短尾段触底高亮**：本轮构造的长文中，`sec-pitfalls`、`sec-hook`、`sec-selfcheck` 三段合计短于 `500px` 可视区，滚动至这三段均触及 `maxScrollTop=1440`；`Learn.vue:487-492` 在触底时高亮末项 `outline-sec-selfcheck`，属常见 scroll-spy 触底策略，前 6 段（`sec-tldr`→`sec-s1`→`sec-s2`→`sec-s3`→`sec-s4`→`sec-example`）与末段（`sec-selfcheck`）均精确一一对应。
2. **AC2 真实栈下的 404 网络控制台报错**：在真实 Fastify（当前未注册 `/audio` 与 `/diagrams` 路由）下遍历 50 份金标讲义（分 10 批用户），Chromium 记录 20 条 `Failed to load resource: the server responded with a status of 404 (Not Found)`，经 URL 追踪全部来自 `404 /api/v1/courses/:id/audio/:nodeId`（10 次）与 `404 /api/v1/courses/:id/diagrams/:nodeId`（10 次），**非网络控制台报错 0 条、`pageErrors` 0 条、KaTeX/字体/JS 报错 0 条**（mock e2e 因 mock 返回 202 故为 0 条 console error）。
3. **AC4 低覆盖但 `status !== 'degraded'` 的 Tab 角标不一致**：构造 `status='verified'` 且 `sourceCoverage=0.45` 时，`LectureView.vue:27` 与 `formatSourceCoverageBadge` 正常显示 `精简版 · 原文覆盖 45%` 与 `以原页为准` 横幅，但 `Learn.vue:128` 仅检查 `lecture.value?.status === 'degraded'`，故 tab 文案为 `讲义`（无 `精简版` 角标）。
4. **备注与预设标签仅 UI 态**：`LearnAuxPanel.vue:99` 已注明“补充说明（当前版本仅记录节点级反馈，备注暂不入库）”，`Learn.vue:533` 遵从负责人裁决忽略 `reason`，仅写入 `api.plan_feedback`（`addMisunderstood`）。

## 四、复现步骤

```powershell
# 环境：Windows 11 / PowerShell 5.1 / Node 22.20.0 / pnpm 11.1.3 / Postgres 16 (localhost:15432)
Set-Location H:\ExamGraph

# 1. 复现批次 pnpm verify 失败（保存完整日志与退出码）
$env:EXAMGRAPH_TEST_DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
$env:EXAMGRAPH_PG_TEST = '1'
pnpm verify > .tmp/workflow/qa-verify.log 2>&1
Write-Host "VERIFY_EXIT=$LASTEXITCODE"
Select-String -Path .tmp/workflow/qa-verify.log -Pattern 'Unhandled|LLM_TEMP_FAILURE|Exit status|Errors'

# 2. 单独复跑 api02 观察竞态稳定性（3 次）
for ($i=1; $i -le 3; $i++) {
  pnpm --filter @examgraph/api test -- api02.integration.test.ts > ".tmp/workflow/qa-api02-run$i.log" 2>&1
  Write-Host "API02_RUN$i=$LASTEXITCODE"
}

# 3. 复跑真实 Fastify + Postgres + Chromium 的 WEB-08 独立核验脚本
pnpm exec tsx .tmp/workflow/qa-web08.ts ac1
pnpm exec tsx .tmp/workflow/qa-web08.ts ac2
pnpm exec tsx .tmp/workflow/qa-web08.ts ac3
pnpm exec tsx .tmp/workflow/qa-web08.ts ac4
pnpm exec tsx .tmp/workflow/qa-web08.ts extra
```

**复现稳定性**：`pnpm verify` 全量并发负载下本轮首次运行即出现（1/1）；单跑 `api02.integration.test.ts` 3 次均为 0（0/3），属高负载时序竞态。

**最小复现数据**：`apps/api/src/api02.integration.test.ts` 第 553–573 行（`AC3：并发两次同节点重写仅创建一个在途任务与一次生成；完成后可再次生成；失败保留旧讲义可重试`）。

## 五、解决方案

**修复方案 A（推荐）**
- 改动文件：`apps/api/src/api02.integration.test.ts`
- 改动内容：在第 501–511 行 `deferred<Lecture>()` 与 `lectureGenerator` 中增加 `genStarted = deferred<void>()` 信号；在每次调用 `currentGate.reject(...)`（第 573 行）之前先 `await genStarted.promise` 确保 `executeRewriteJob` 已进入 `generator` 并挂载 rejection handler，彻底消除时序竞态。
- 关键代码：
  ```ts
  let genStarted = deferred<void>();
  // lectureGenerator 内：
  lectureGenerator: async (ctx) => {
    callCount += 1;
    genStarted.resolve();
    return currentGate.promise.then((value) => ({ ...value, nodeId: ctx.node.id }));
  },
  // 第二次重写（job3）前重置 genStarted，拒绝前等待：
  currentGate = deferred<Lecture>();
  genStarted = deferred<void>();
  const r3 = await app.inject({ /* ... */ });
  // ... staleRead 校验 ...
  await genStarted.promise;
  currentGate.reject(new Error('LLM_TEMP_FAILURE'));
  ```
- 可选顺带改进（非阻塞）：`Learn.vue:128` 改为 `if (lecture.value !== null && (lecture.value.status === 'degraded' || lecture.value.sourceCoverage < 0.6)) return '精简版';`，与 `LectureView.vue:27` 保持一致。
- 回归风险：仅收紧测试同步点，不改变生产 `routes/lectures.ts` 行为；若 `generator` 因前置失败未调用，测试会超时报错而非吞错。
- 预计工作量：15 分钟。

**验收复跑清单**（修复后需重新执行）
- 全量 `EXAMGRAPH_TEST_DATABASE_URL=... EXAMGRAPH_PG_TEST=1 pnpm verify`（须 `VERIFY_EXIT=0` 且无 `Unhandled Rejection` / `PromiseRejectionHandledWarning`）
- `WEB-08` 与 `WEB-09` round 2 复核（如同步改 `Learn.vue:128`，另复跑 `WEB-08 AC4`）

## 六、证据附录

### AC1

**执行命令**

```powershell
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm exec tsx .tmp/workflow/qa-web08.ts ac1
```

**真实输出**（来自 `.tmp/workflow/qa-w08-ac1.log`，退出码 `1`，因脚本对短尾段断言过严，详情见 §三观察项 1）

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

**判定**：`PASS`（滚动正文从顶到底左栏高亮随 `scrollTop` 连续切换 `tldr→s1→s2→s3→s4→example→selfcheck`，点击 `outline-sec-s2` 跳回 `scrollTop=425`；尾段 `pitfalls`/`hook` 因总高触底 `1440` 触发触底高亮末段逻辑）。

### AC2

**执行命令**

```powershell
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm exec tsx .tmp/workflow/qa-web08.ts ac2
```

**真实输出**（来自 `.tmp/workflow/qa-w08-ac2-urls.log`，退出码 `0`）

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

**判定**：`PASS`（50 份金标实跑讲义全部 120 条公式渲染为 `.katex`、0 fallback、0 `pageErrors`、0 非网络 `console.error`；全部 20 条 404 均属未挂载 `/audio`、`/diagrams` 接口；非法 LaTeX 安全降级原文，`trust: false` 下 `<a>`、`href`、`onclick`、`.evil-cls`、`#evil-id` 均为 0）。

### AC3

**执行命令**

```powershell
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm exec tsx .tmp/workflow/qa-web08.ts ac3
```

**真实输出**（来自 `.tmp/workflow/qa-w08-ac3.log`，退出码 `0`）

```text
=== WEB-08 AC3 ===
{
  "nLow": "n_low_a000b6a7",
  "nHigh": "n_high_a000b6a7",
  "planResponses": [
    [
      {
        "nodeId": "n_low_a000b6a7",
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
        "nodeId": "n_high_a000b6a7",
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
        "nodeId": "n_low_a000b6a7",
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
        "nodeId": "n_high_a000b6a7",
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
        "nodeId": "n_low_a000b6a7",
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
        "nodeId": "n_high_a000b6a7",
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
        "nodeId": "n_low_a000b6a7",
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
        "nodeId": "n_high_a000b6a7",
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
      "node_id": "n_low_a000b6a7",
      "kind": "misunderstood"
    }
  ],
  "feedbackDbAfterLow2": [
    {
      "node_id": "n_low_a000b6a7",
      "kind": "misunderstood"
    }
  ],
  "feedbackDbAfterHigh": [
    {
      "node_id": "n_high_a000b6a7",
      "kind": "misunderstood"
    },
    {
      "node_id": "n_low_a000b6a7",
      "kind": "misunderstood"
    }
  ],
  "learningEventActions": [
    "open",
    "view"
  ]
}
```

**判定**：`PASS`（`nLow` 写入 `api.plan_feedback` 后 `penalty: 0→0.25`、`confusion: 0.32→0.57` 且重复提交去重；`nHigh` `penalty: 0→0.25`、`confusion: clamp(0.82+0.25,0,1)=1` 且保留 `nLow` 行；`learn_event_action` 未新增枚举）。

### AC4

**执行命令**

```powershell
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm exec tsx .tmp/workflow/qa-web08.ts ac4
```

**真实输出**（来自 `.tmp/workflow/qa-w08-ac4.log`，退出码 `0`）

```text
=== WEB-08 AC4 ===
{
  "degradedStatus": {
    "tabText": "讲义精简版",
    "badgeText": "精简版 · 原文覆盖 42%",
    "bannerText": "本讲义部分内容未能在课件中找到原文依据，请以原页为准。"
  },
  "verifiedLowCoverage": {
    "tabText": "讲义",
    "badgeText": "精简版 · 原文覆盖 45%",
    "bannerText": "本讲义部分内容未能在课件中找到原文依据，请以原页为准。"
  }
}
```

**判定**：`PASS`（`degraded` 讲义同时显示 tab 角标、覆盖率徽章与“以原页为准”提示；`verified` + 低覆盖非阻塞观察项见 §三）。

### 额外核验（术语表、逐段定位原文、`Last-Modified` 与缺失回退）

**执行命令**

```powershell
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm exec tsx .tmp/workflow/qa-web08.ts extra
```

**真实输出**（来自 `.tmp/workflow/qa-w08-extra.log`，退出码 `0`）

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
    "heading": "课件原页 · 第 2 页（d_qa08_ext_e96ec9d6）",
    "highlightedIds": [
      "b2"
    ]
  },
  "metaWithoutLastModified": "AI 生成讲义 · 生成时间未记录 · 请结合原页核对",
  "emptyGlossaryText": "本节点术语表（0） 关闭 当前节点暂无术语定义。"
}
```

## 七、批次附加检查（本批完整原文归档，WEB-09 报告引用本节）

| 检查项 | 结果 | 证据 |
|--------|------|------|
| 基线 21 文件 SHA-256 与 `BUNDLE_SHA256`（验收前后） | PASS | `FILES_CHECKED=21 MISMATCH=0`，`BUNDLE_SHA256=b0d0d06c9359230f3d79a2acb52fa8cfb49530ca2669af0bb04e6e7e22207553`，`BUNDLE_MATCH=true`（见下方原文） |
| `pnpm schema:check` | PASS | `SCHEMA_CHECK_EXIT=0`，全部 32 个 schema 一致（见下方原文） |
| `EXAMGRAPH_PG_TEST=1 pnpm verify` | **FAIL** | `VERIFY_EXIT=1`：`apps/api/src/api02.integration.test.ts:573:24` `Unhandled Rejection: Error: LLM_TEMP_FAILURE`（见下方原文） |
| 独立补跑 `check:boundaries` / `check:strict` / `check:strict --negative` / 根 `vitest run` | PASS | 四项退出码均为 `0`（见下方原文） |
| `pnpm --filter @examgraph/web build` | PASS | `BUILD_EXIT=0`，`built in 755ms`（见下方原文） |
| `pnpm --filter @examgraph/web test:e2e` | PASS | `E2E_EXIT=0`，`31 passed (33.8s)`（见下方原文） |
| 公开契约与裁决口径 | PASS | `addSelfcheckFailed` 可选向后兼容；`GET .../lectures/:nodeId` 返回 `last-modified`；未改动 `packages/schema` / `packages/db` / `packages/engine`（`git diff -- packages/schema packages/db packages/engine` 为空）；`katex@0.19.1` 已登记 `docs/upstream-reuse.md:41-43` |
| 密钥扫描（21 个变更文件） | PASS | `SCANNED_FILES=21 SECRET_HITS=0` |
| ADR-3 包边界 | PASS | 88 个文件，0 处违规 |
| `WEB-07` P2 真实栈回归（默认 `RATE_LIMIT_GENERAL=60/min`） | PASS | 10 节点 + 10 次切 tab：`totalRateLimitedRequests=55 (<60)`、`count429=0`、`maxPostStatePerNav=1`、后退/前进可写回、双向 `<250ms` 零串写（见下方原文） |

### 7.1 `pnpm schema:check` 原文（`SCHEMA_CHECK_EXIT=0`）

```text
node.exe : $ tsx scripts/export-json-schema.ts --check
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

（完整逐行输出留存 `.tmp/workflow/qa-schema-check.log`。）

### 7.2 `EXAMGRAPH_PG_TEST=1 pnpm verify` 原文（`VERIFY_EXIT=1`）

```text
packages/schema test:  Test Files  2 passed (2) / Tests  85 passed (85)
packages/media test:  Test Files  5 passed (5) / Tests  44 passed (44)
packages/docparse test:  Test Files  17 passed (17) / Tests  192 passed (192)
packages/db test:  Test Files  1 passed | 1 skipped (2) / Tests  38 passed | 6 skipped (44)
packages/engine test:  Test Files  14 passed (14) / Tests  207 passed (207)
apps/web test:  Test Files  26 passed (26) / Tests  148 passed (148)
packages/agent test:  Test Files  16 passed (16) / Tests  129 passed (129)
packages/eval test:  Test Files  6 passed (6) / Tests  32 passed (32)
(node:27016) PromiseRejectionHandledWarning: Promise rejection was handled asynchronously (rejection id: 1)
(Use `node --trace-warnings ...` to show where the warning was created)
apps/api test:   ✓ src/api02.integration.test.ts (5 tests) 1060ms
apps/api test:   ✓ src/api03.integration.test.ts (8 tests) 2168ms
apps/api test:   ✓ src/api01.integration.test.ts (11 tests) 7088ms
⎯⎯⎯⎯⎯⎯ Unhandled Errors ⎯⎯⎯⎯⎯⎯
Vitest caught 1 unhandled error during the test run.
This might cause false positive tests. Resolve unhandled errors to make sure your tests are not affected.
⎯⎯⎯⎯ Unhandled Rejection ⎯⎯⎯⎯
Error: LLM_TEMP_FAILURE
 ❯ src/api02.integration.test.ts:573:24
    571|
    572|     // 注入失败 → job3 置 failed、发 asset_failed、保留第一版
    573|     currentGate.reject(new Error('LLM_TEMP_FAILURE'));
       |                        ^
    574|     for (let i = 0; i < 40; i += 1) {
    575|       await new Promise((resolve) => setTimeout(resolve, 25));
 ❯ process.processTicksAndRejections node:internal/process/task_queues:105:5
 ❯ ../../node_modules/.pnpm/vitest@5.1.2_@opentelemetry_2299264692774da9784809cf4ab015dd/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:2864:20
 Test Files  20 passed (20)
      Tests  112 passed (112)
     Errors  1 error
   Start at  16:22:49
   Duration  8.26s (tests 68%, import 29%, transform 2%, worker 1%)
Failed
H:\ExamGraph\apps\api:
[ERR_PNPM_RECURSIVE_RUN_FIRST_FAIL] @examgraph/api@0.1.0 test: `vitest run`
Exit status 1
[ELIFECYCLE] Test failed. See above for more details.
[ELIFECYCLE] Command failed with exit code 1.
VERIFY_EXIT=1
```

（`eslint .` 与全部 9 个 workspace 的 `typecheck` 在同一日志中均无错误通过；完整日志留存 `.tmp/workflow/qa-verify.log`。）

### 7.3 单独补跑剩余阶段原文

```text
$ tsx scripts/check-boundaries.ts
== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==
[packages/schema] 扫描 13 个源文件，命中 0 处
[packages/engine] 扫描 32 个源文件，命中 0 处
[packages/docparse] 扫描 43 个源文件，命中 0 处
合计：88 个文件，0 处违规（允许范围：0）
BOUNDARIES_EXIT=0

$ tsx scripts/check-strict.ts
== 严格模式正向验证（真实代码零错误） ==
PASS  根 tsconfig 无错误
STRICT_EXIT=0

$ tsx scripts/check-strict.ts "--negative"
== 严格模式反例验证（探针必须被 tsc 抓到） ==
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
STRICT_NEG_EXIT=0

(root vitest run)
 Test Files  14 passed (14)
      Tests  115 passed (115)
   Start at  16:24:07
   Duration  5.86s (tests 90%, import 7%, transform 2%, worker 1%)
ROOT_TEST_EXIT=0

api02 standalone 3 runs (EXAMGRAPH_PG_TEST=1):
qa-api02-run1.log:  Test Files  1 passed (1)  Tests  5 passed (5)  API02_RUN1=0
qa-api02-run2.log:  Test Files  1 passed (1)  Tests  5 passed (5)  API02_RUN2=0
qa-api02-run3.log:  Test Files  1 passed (1)  Tests  5 passed (5)  API02_RUN3=0
```

### 7.4 `pnpm --filter @examgraph/web build` 与 `test:e2e` 原文

```text
dist/assets/index-BsjUWSvG.css                           73.80 kB │ gzip:  16.43 kB
dist/assets/index-Dcz6vahZ.js                           969.90 kB │ gzip: 303.49 kB
dist/assets/elk.bundled-1Ynzv6Ip.js                   1,465.62 kB │ gzip: 453.39 kB
✓ built in 755ms
BUILD_EXIT=0

Running 31 tests using 1 worker
  ok 20 e2e\web08.spec.ts:7:1 › WEB-08 AC1/AC2：滚动正文左栏大纲高亮跟随，KaTeX 公式与 speech 正常渲染且零控制台报错 (530ms)
  ok 21 e2e\web08.spec.ts:43:1 › WEB-08 AC3/AC4：没懂反馈使下一次判定 penalty 从 0→0.25，degraded 讲义展示以原页为准 (600ms)
  ok 22 e2e\web09.spec.ts:7:1 › WEB-09 AC1/AC2/AC3：三题型各答对错一次、/grade 仅含 itemId+answer、随堂 clamp 更新并保留 done (1.7s)
  31 passed (33.8s)
E2E_EXIT=0
```

### 7.5 密钥扫描与基线校验原文

```text
SCANNED_FILES=21 SECRET_HITS=0
FILES_CHECKED=21 MISMATCH=0
BUNDLE_SHA256=b0d0d06c9359230f3d79a2acb52fa8cfb49530ca2669af0bb04e6e7e22207553
BUNDLE_MATCH=true
LEFTOVER_QA_USERS=0 []
```

### 7.6 `WEB-07` P2 去重真实栈回归原文（默认 `RATE_LIMIT_GENERAL=60/min`，无覆盖）

执行命令：`EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph' pnpm exec tsx .tmp/workflow/qa-web07-p2.ts`（`W07_P2=0`，日志 `.tmp/workflow/qa-w07-p2.log`）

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
      "GET /api/v1/courses/:id/doc-pages?docId=d_qa07_79fa4bb7&page=1": 1,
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

- 疑问：无阻塞性规格冲突。补充记录 `WEB-08` 涉及的 404 控制台报错现象（未挂载的 `/audio` 与 `/diagrams` 接口在真实 Fastify 下返回 404，被 Chromium 记为网络 `console.error`，建议后续在 `MEDIA`/`DIAGRAM` 路由落地前确认是否维持 404 或按 §7.1 返回 202）。
- 需裁决方：项目负责人（仅作后续迭代参考，不阻塞 `WEB-08`）。

## 九、结论摘要

`WEB-08` 的四条验收项（`AC1`–`AC4`）及术语表/定位原文/`Last-Modified`/缺失时间回退/XSS 禁用扩展均在真实 Fastify + Postgres + Chromium 下实测通过，50 份金标讲义 120/120 条公式零报错渲染，`WEB-07` P2 去重回归（默认 60/min 限流）实测 `55 < 60`、`count429=0`、`POST /state` 无重复。因同批变更文件 `apps/api/src/api02.integration.test.ts:573:24` 在 `EXAMGRAPH_PG_TEST=1 pnpm verify` 全量执行时触发 `Unhandled Rejection: LLM_TEMP_FAILURE` 导致 `VERIFY_EXIT=1`，按总判定规则判 **`FAIL`**。修复该测试同步竞态后重跑全量 `pnpm verify` 并开 round 2 复验即可。
