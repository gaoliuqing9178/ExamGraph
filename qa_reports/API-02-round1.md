# 验收报告 · API-02

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | API-02 |
| feature_title | 讲义接口：按节点取讲义、触发重写、按优先级排队生成主线前 N 个节点。 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-21 / T8** |
| 报告生成时间 | 2026-12-21 22:45 |
| 代码基线 | `HEAD` `732ac2eb24a1ccdcd3052427a20dbe5348702463` + 12 个待提交变更文件（清单 `BUNDLE_SHA256=e67054dc53790af1edc052240e5532b42d306b8f88446c7aa8d1efc34b6a5878`，逐文件 SHA-256 核对全匹配） |
| 验收方 | QA-R1（独立验收子代理，全新上下文，未参与实现） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 真实 `qwen3.8-flash`（DashScope，`enable_thinking: false`）+ 主金标课程（`tcpip-routing-2026`，178 页 / 50 节点）+ 真实 Postgres 三次实跑均达成首屏 ≤15s 与首批 5 节点 ≤60s；干净 HTTP 200 轮次首屏 `14,265 ms`（引擎 `14,118 ms`）、前 3 全就绪 `34,240 ms`、前 5 全就绪 `51,025 ms`（5/5 `verified`、`LectureSchema` 全过、`failedCount=0`），前三严格先占并发槽（§六 AC1）。 |
| AC2 | PASS | 独立 PG + Fastify 实测：未生成前返回 `202 { status: 'pending' }`；批次运行中目标未完节点返回 `202 { status: 'running', jobId }`（验证 JSONB `@>` 匹配），同批已完节点、他课已完节点与跨账号 `404` 四路并发读总耗时 `27 ms` 不阻塞；就绪（含 `degraded` 与 `verified`）均返回 `200` 合法 `Lecture`（§六 AC2）。 |
| AC3 | PASS | 独立 PG + Fastify 实测：同节点 5 路并发 `POST /rewrite` 全部返回 `202` 且 `jobId` 唯一（`uniqueJobIdsCount=1`、`activeJobCount=1`、首轮生成次数 `1`）；完成后新请求获新 `jobId` 且重写期间 `GET` 仍返回旧版 `200`；失败置 `failed` 发 1 条 `asset_failed` 且不泄露错误文本并保留旧版；失败后可重试成功；取消 `DELETE` 返回 `204` 且不覆盖新版；`reason` 日志脱敏、未知字段/超长 `400`、月配额耗尽 `422 TOKEN_BUDGET_EXCEEDED`（§六 AC3）。 |

> 总判定规则：全部 AC 为 `PASS` 且批次附加检查全过 → `PASS`。本轮 AC1–AC3 与 §七 全部附加检查均为 `PASS`，故总判定为 `PASS`。注：AC1 真实模型首屏余量偏紧（见 §八 风险提示），AC3 有跨 `lecture_batch`/`lecture_rewrite` 去重边界观察（见 §八）。

## 三、通过 / 失败原因

全部 AC 达成。

- **AC1 达成**：无 `Plan` 时按 D7 裁决以 `node.weight.value` 降序 + `hard ∪ soft` 拓扑序 + 章序 + ID 选出 `n-ospf-overview`（3.15）、`n-router`（2.6）、`n-distance-vector`（2.6）、`n-encapsulation`（2.6）、`n-link-state`（2.6）；并发上限 3 时前三节点在 `graphReadyAt +104/+106/+107 ms` 率先启动，第 4、5 节点在首屏槽释放后依次补入。三次真实 `qwen3.8-flash` 实跑均满足 ≤15s 与 ≤60s：
  - 第 1 次（engine 指标有效；HTTP 轮询因 200ms×5 触发默认 60/min 限流未记录 HTTP 200）：`firstElapsedMs=12,870 ms`、`top3ElapsedMs=33,566 ms`、`top5ElapsedMs=48,907 ms`、`failedCount=0`（4 `ready` + 1 `degraded`）。
  - 第 2 次（末尾 `job_events.created_at` 查询列名报错致脚本退出码 1；provider 耗时显示槽 2 `n-router` 未触发重写于 `12,129 ms` 返回，全部 11 次调用于 `55,908 ms` 结束）。
  - 第 3 次（干净 HTTP 200 校验，退出码 0）：`firstElapsedMs=14,118 ms` / HTTP `14,265 ms`、`top3ElapsedMs=34,146 ms` / HTTP `34,240 ms`、`top5ElapsedMs=50,938 ms` / HTTP `51,025 ms`、5/5 `verified`、`sourceCoverage` 为 `[1, 0.8, 1, 1, 1]`、`totalUsage=101,676 tokens`。
  - **风险对比**：期望首屏 ≤`15,000 ms`，第 3 次实测 HTTP `14,265 ms`（余量 `735 ms`）；单次 `qwen3.8-flash` 调用 `8.4–19.3 s`，若某次运行前三节点同时触发 S8 定向重写（第 2 次模型调用），单节点耗时升至 `22–34 s`，首屏存在超 15s 波动风险（记录于 §五/§八）。
- **AC2 达成**：期望未就绪返回 `202` 不阻塞、已就绪返回 `200 Lecture`（过 `LectureSchema`）、跨课程并发读不阻塞。实测待生成返回 `202 { status: 'pending' }`；`lecture_batch` 执行期间未完节点返回 `202 { status: 'running', jobId }`，同批已完与他课已完返回 `200`（`LectureSchema` 合法），跨账号返回 `404`，四路并发耗时 `27 ms`；完成后 `degraded` 节点同样返回 `200` 合法 `Lecture`。
- **AC3 达成**：期望同节点并发重写仅创建一个在途任务和一次生成，完成后可再生成。实测 5 路并发仅产生 1 个 `jobId`（`public.jobs` 活跃行 `1`）与 `1` 次生成调用；完成后二次重写得到新 `jobId`，期间 `GET` 仍返回第一版 `200`；失败保留第一版并记录 `asset_failed`；再试成功更新为第二版；取消后迟到结果不覆盖第二版；日志无 `reason` 泄露。

## 四、复现步骤

> 环境：Windows 11 + PowerShell 5.1；Node 22；pnpm 11.1.3；Postgres 运行于 `localhost:15432`；环境变量已设置 `DASHSCOPE_API_KEY`（脚本与报告均不打印密钥）。工作目录均为 `H:/ExamGraph`。

```powershell
# 0) 基线哈希核对、全量门禁（含 PG 集成）与 schema 一致性
cd H:\ExamGraph
git rev-parse HEAD
git status --short
$env:EXAMGRAPH_TEST_DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
$env:EXAMGRAPH_PG_TEST = '1'
pnpm verify
pnpm schema:check

# 1) API-02 单元与 PG 集成测试（补充校验）
pnpm --filter @examgraph/api exec vitest run src/lectures.test.ts src/api02.integration.test.ts

# 2) AC1 真实 qwen3.8-flash + 主金标课程 + 真实 Postgres + HTTP 200 计时探针
pnpm exec tsx .tmp/workflow/qa-r1/qa-api02-ac1-real.ts

# 3) AC2 & AC3 独立 PG + Fastify 并发/去重/失败保留/取消/脱敏/配额探针
pnpm exec tsx .tmp/workflow/qa-r1/qa-api02-ac2-ac3.ts

# 4) ADR-3 包边界检查
node --import tsx scripts/check-boundaries.ts
```

**复现稳定性**：
- AC2、AC3 与单元/集成测试每次必现（确定性 Postgres 与受控生成器）。
- AC1 受真实 DashScope 网络与 S8 是否触发二次定向重写影响存在耗时波动：3 次实测首屏为 `12.87s` / `~12.13s` / `14.27s`（均 ≤15s），首批 5 节点为 `48.91s` / `~55.91s` / `51.03s`（均 ≤60s）。

**最小复现数据**：
- AC1 主金标：`data/presets/tcpip-routing-2026/graph.json`（50 节点）+ `data/presets/tcpip-routing-2026/source/TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx`（178 页）。
- AC2/AC3：内联于 `.tmp/workflow/qa-r1/qa-api02-ac2-ac3.ts`（临时用户均在 `finally` 中级联清理）。

## 五、解决方案

**无需阻塞修复（本轮验收通过）**；提出两项非阻塞优化建议供后续迭代评估：

1. **首屏 15s 余量加固（非阻塞建议）**
   - 涉及文件：`apps/api/src/routes/lectures.ts`（`enqueueLectureBatch` / `createDefaultLectureGenerator`）、`packages/agent/src/stages/s8-lecture.ts`。
   - 现象与风险：第 3 次实测首屏 HTTP 可读时间为 `14,265 ms`，距 `15,000 ms` 仅剩 `735 ms`；单节点触发 S8 定向重写后可达 `22–34 s`。
   - 建议方案：若后续真实压测中出现首屏 >15s，可将首批并发上限从 3 调到 5，或对首屏 3 节点支持先落库 `draft` / 首轮结果再后台异步定向重写。
   - 回归风险：调整并发需核对 DashScope 限流与 `agent08` 覆盖率口径；先落库首轮结果需明确前端 `draft` 展示态。
2. **批生成与手动重写跨任务去重（非阻塞建议）**
   - 涉及文件：`apps/api/src/routes/lectures.ts` 第 840–850 行。
   - 现状：`POST /rewrite` 仅按 `checkpoint->>'task' = 'lecture_rewrite'` 去重；当某节点仍在 `lecture_batch` 运行中时，手动 `POST /rewrite` 会新建独立任务并行生成（实测 `rewriteDuringBatch.sameAsBatchJob=false`）。
   - 建议方案：若产品期望禁止同节点批生成与重写并行竞争，可在 `existing` 查询中纳入 `checkpoint->'nodeIds' @> to_jsonb($2::text)` 或在文档明确仅限 `rewrite` 去重。
   - 回归风险：若纳入批生成去重，需确保批内某节点已落库但批任务尚未全完时仍允许用户重写该节点。

**验收复跑清单**（若后续采纳上述调整）：
- API-02 AC1（真实 `qwen3.8-flash` 多次计时）、AC2（运行中 GET 与并发读）、AC3（并发重写去重与完成后重写），以及全量 `pnpm verify`。

## 六、证据附录

### AC1

**执行命令**

```powershell
cd H:\ExamGraph
$env:EXAMGRAPH_TEST_DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
$env:EXAMGRAPH_PG_TEST = '1'
pnpm exec tsx .tmp/workflow/qa-r1/qa-api02-ac1-real.ts
```

**真实输出（第 3 次运行，干净 HTTP 200 校验，退出码 0；完整落盘 `.tmp/workflow/qa-r1/api02-ac1-real.json`）**

```json
{
  "courseId": "c_qa_a7081d91",
  "model": "qwen3.8-flash",
  "disableThinking": true,
  "graphReadyAt": "2026-12-21T14:43:01.811Z",
  "outcome": {
    "jobId": "j_c1f160a6-74ad-4177-9dea-53f571f9b810",
    "courseId": "c_qa_a7081d91",
    "nodeIds": [
      "n-ospf-overview__c_qa_a7081d91",
      "n-router__c_qa_a7081d91",
      "n-distance-vector__c_qa_a7081d91",
      "n-encapsulation__c_qa_a7081d91",
      "n-link-state__c_qa_a7081d91"
    ],
    "graphReadyAt": "2026-12-21T14:43:01.811Z",
    "firstReadyAt": "2026-12-21T14:43:15.929Z",
    "firstElapsedMs": 14118,
    "top3ReadyAt": "2026-12-21T14:43:35.957Z",
    "top3ElapsedMs": 34146,
    "top5ReadyAt": "2026-12-21T14:43:52.749Z",
    "top5ElapsedMs": 50938,
    "nodes": [
      {
        "nodeId": "n-ospf-overview__c_qa_a7081d91",
        "startedAt": "2026-12-21T14:43:01.915Z",
        "readyAt": "2026-12-21T14:43:24.271Z",
        "elapsedMs": 22356,
        "status": "ready"
      },
      {
        "nodeId": "n-router__c_qa_a7081d91",
        "startedAt": "2026-12-21T14:43:01.917Z",
        "readyAt": "2026-12-21T14:43:35.957Z",
        "elapsedMs": 34040,
        "status": "ready"
      },
      {
        "nodeId": "n-distance-vector__c_qa_a7081d91",
        "startedAt": "2026-12-21T14:43:01.918Z",
        "readyAt": "2026-12-21T14:43:15.929Z",
        "elapsedMs": 14011,
        "status": "ready"
      },
      {
        "nodeId": "n-encapsulation__c_qa_a7081d91",
        "startedAt": "2026-12-21T14:43:15.951Z",
        "readyAt": "2026-12-21T14:43:48.306Z",
        "elapsedMs": 32355,
        "status": "ready"
      },
      {
        "nodeId": "n-link-state__c_qa_a7081d91",
        "startedAt": "2026-12-21T14:43:24.291Z",
        "readyAt": "2026-12-21T14:43:52.749Z",
        "elapsedMs": 28458,
        "status": "ready"
      }
    ],
    "failedCount": 0
  },
  "httpRead": {
    "n-ospf-overview__c_qa_a7081d91": {
      "first202Code": 202,
      "first202Status": "running",
      "first202JobId": "j_c1f160a6-74ad-4177-9dea-53f571f9b810",
      "http200At": "2026-12-21T14:43:24.428Z",
      "http200ElapsedMs": 22617,
      "schemaOk": true,
      "status": "verified",
      "sourceCoverage": 1,
      "sectionCount": 5,
      "assetReadyDbAt": "2026-12-21T14:43:24.271Z"
    },
    "n-router__c_qa_a7081d91": {
      "first202Code": 202,
      "first202Status": "running",
      "first202JobId": "j_c1f160a6-74ad-4177-9dea-53f571f9b810",
      "http200At": "2026-12-21T14:43:36.051Z",
      "http200ElapsedMs": 34240,
      "schemaOk": true,
      "status": "verified",
      "sourceCoverage": 0.8,
      "sectionCount": 5,
      "assetReadyDbAt": "2026-12-21T14:43:35.957Z"
    },
    "n-distance-vector__c_qa_a7081d91": {
      "first202Code": 202,
      "first202Status": "running",
      "first202JobId": "j_c1f160a6-74ad-4177-9dea-53f571f9b810",
      "http200At": "2026-12-21T14:43:16.076Z",
      "http200ElapsedMs": 14265,
      "schemaOk": true,
      "status": "verified",
      "sourceCoverage": 1,
      "sectionCount": 5,
      "assetReadyDbAt": "2026-12-21T14:43:15.929Z"
    },
    "n-encapsulation__c_qa_a7081d91": {
      "first202Code": 202,
      "first202Status": "running",
      "first202JobId": "j_c1f160a6-74ad-4177-9dea-53f571f9b810",
      "http200At": "2026-12-21T14:43:48.482Z",
      "http200ElapsedMs": 46671,
      "schemaOk": true,
      "status": "verified",
      "sourceCoverage": 1,
      "sectionCount": 4,
      "assetReadyDbAt": "2026-12-21T14:43:48.306Z"
    },
    "n-link-state__c_qa_a7081d91": {
      "first202Code": 202,
      "first202Status": "running",
      "first202JobId": "j_c1f160a6-74ad-4177-9dea-53f571f9b810",
      "http200At": "2026-12-21T14:43:52.836Z",
      "http200ElapsedMs": 51025,
      "schemaOk": true,
      "status": "verified",
      "sourceCoverage": 1,
      "sectionCount": 4,
      "assetReadyDbAt": "2026-12-21T14:43:52.749Z"
    }
  },
  "httpMilestones": {
    "firstReadableMs": 14265,
    "top3AllReadableMs": 34240,
    "top5AllReadableMs": 51025
  },
  "totalUsage": {
    "course": 101676,
    "job": 101676,
    "step": 0,
    "warning": false,
    "blocked": false
  }
}
```

前序两次实跑关键原文摘要（同脚本、同课程、同模型）：
- 第 1 次（`.tmp/workflow/qa-r1/qa-api02-ac1-real.log`，`courseId=c_qa_f2408a19`，`AC1_REAL_EXIT=0`；高频轮询触达默认 60/min 限流故仅引用 `outcome`）：
  ```text
  "graphReadyAt": "2026-12-21T14:39:56.008Z",
  "firstReadyAt": "2026-12-21T14:40:08.878Z",
  "firstElapsedMs": 12870,
  "top3ReadyAt": "2026-12-21T14:40:29.574Z",
  "top3ElapsedMs": 33566,
  "top5ReadyAt": "2026-12-21T14:40:44.915Z",
  "top5ElapsedMs": 48907,
  "failedCount": 0
  ```
- 第 2 次（`.tmp/workflow/qa-r1/qa-api02-ac1-real-v2.log`，`courseId=c_qa_687d1c89`，`AC1_REAL_V2_EXIT=1` 因末尾查询 `job_events.created_at` 不存在）：
  ```text
  {"event":"batch_enqueued","jobId":"j_94334479-a0fa-44eb-9b3b-0ae945a0ea00","graphReadyAt":"2026-12-21T14:41:31.972Z",...}
  {"event":"provider_ok","tier":"reasoning","model":"qwen3.8-flash","startedAt":"2026-12-21T14:41:32.147Z","elapsedMs":11954,"outChars":5349,"promptTokens":6840,"completionTokens":1463}
  {"event":"provider_ok","tier":"reasoning","model":"qwen3.8-flash","startedAt":"2026-12-21T14:41:44.128Z","elapsedMs":10401,"outChars":4549,"promptTokens":6336,"completionTokens":1129}
  {"event":"provider_ok","tier":"reasoning","model":"qwen3.8-flash","startedAt":"2026-12-21T14:42:17.324Z","elapsedMs":10556,"outChars":2450,"promptTokens":6892,"completionTokens":1114}
  column "created_at" does not exist
  ```

**判定**：`PASS`

### AC2

**执行命令**

```powershell
cd H:\ExamGraph
$env:EXAMGRAPH_TEST_DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
$env:EXAMGRAPH_PG_TEST = '1'
pnpm exec tsx .tmp/workflow/qa-r1/qa-api02-ac2-ac3.ts
```

**真实输出（`AC1_AC2_BATCH_AND_CONCURRENT` 节原文，`AC2_AC3_EXIT=0`）**

```json
{
  "section": "AC1_AC2_BATCH_AND_CONCURRENT",
  "selNoPlanMatches": true,
  "selNoPlan": [
    "n_d_63685f00",
    "n_c_63685f00",
    "n_e_63685f00",
    "n_b_63685f00",
    "n_a_63685f00"
  ],
  "expectNoPlan": [
    "n_d_63685f00",
    "n_c_63685f00",
    "n_e_63685f00",
    "n_b_63685f00",
    "n_a_63685f00"
  ],
  "batchJobId": "j_47dd2c93-afa7-4b8e-938e-72d32e1ed08c",
  "batchBefore": {
    "status": 202,
    "body": {
      "status": "pending"
    }
  },
  "whileRunning": {
    "concurrentReadElapsedMs": 27,
    "nodeC": {
      "status": 202,
      "body": {
        "status": "running",
        "jobId": "j_47dd2c93-afa7-4b8e-938e-72d32e1ed08c"
      }
    },
    "nodeD": {
      "status": 200,
      "schemaOk": true,
      "statusField": "verified"
    },
    "courseBNodeX": {
      "status": 200,
      "schemaOk": true,
      "tldr": "CourseB-Ready 一句话总结。"
    },
    "crossUser": {
      "status": 404,
      "body": {
        "error": {
          "code": "NOT_FOUND",
          "message": "资源不存在",
          "retryable": false
        }
      }
    }
  },
  "rewriteDuringBatch": {
    "status": 202,
    "body": {
      "jobId": "j_e7cfa19f-5e23-4212-a92c-4da7940173e5"
    },
    "sameAsBatchJob": false
  },
  "batchOutcome": {
    "firstElapsedMs": 20,
    "top3ElapsedMs": 157,
    "top5ElapsedMs": 157,
    "failedCount": 0,
    "nodeIds": [
      "n_d_63685f00",
      "n_c_63685f00",
      "n_e_63685f00",
      "n_b_63685f00",
      "n_a_63685f00"
    ]
  },
  "nodeCAfter": {
    "status": 200,
    "schemaOk": true,
    "lectureStatus": "degraded"
  }
}
```

**判定**：`PASS`

### AC3

**执行命令**

```powershell
cd H:\ExamGraph
$env:EXAMGRAPH_TEST_DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
$env:EXAMGRAPH_PG_TEST = '1'
pnpm exec tsx .tmp/workflow/qa-r1/qa-api02-ac2-ac3.ts
```

**真实输出（`AC3_AND_GUARDS` 节原文，`AC2_AC3_EXIT=0`）**

```json
{
  "section": "AC3_AND_GUARDS",
  "fiveStatuses": [
    202,
    202,
    202,
    202,
    202
  ],
  "uniqueJobIdsCount": 1,
  "activeJobCount": 1,
  "getWhileRewriting": {
    "status": 202,
    "body": {
      "status": "running",
      "jobId": "j_6a551dae-4274-4396-afac-3d6cba71dc7e"
    }
  },
  "firstJob": {
    "status": "done",
    "countAfterFirst": 1,
    "observedReasonSet": false,
    "v1Tldr": "V1 一句话总结。"
  },
  "secondJob": {
    "httpStatus": 202,
    "isNewJobId": true,
    "getDuringRw2Status": 200,
    "getDuringRw2Tldr": "V1 一句话总结。",
    "finalStatus": "failed",
    "errorObj": {
      "code": "Error",
      "message": "讲义生成失败，已保留原内容"
    },
    "assetFailedCount": 1,
    "keptV1Tldr": "V1 一句话总结。"
  },
  "thirdJob": {
    "httpStatus": 202,
    "isNewJobId": true,
    "finalStatus": "done",
    "v2Tldr": "V2 一句话总结。",
    "totalGenCount": 4
  },
  "fourthCancelled": {
    "cancelStatus": 204,
    "keptV2Tldr": "V2 一句话总结。"
  },
  "reasonLeakedInLogs": false,
  "badExtraStatus": 400,
  "badLongStatus": 400,
  "quotaRes": {
    "status": 422,
    "code": "TOKEN_BUDGET_EXCEEDED"
  }
}
```

**判定**：`PASS`

### 补充：`API-02` 候选单测与集成测试原文

**执行命令**

```powershell
cd H:\ExamGraph
$env:EXAMGRAPH_TEST_DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
$env:EXAMGRAPH_PG_TEST = '1'
pnpm --filter @examgraph/api exec vitest run src/lectures.test.ts src/api02.integration.test.ts
```

**真实输出**

```text
 RUN  v5.1.2 H:/ExamGraph/apps/api

 ✓ src/lectures.test.ts (6 tests) 105ms
 ✓ src/api02.integration.test.ts (5 tests) 969ms

 Test Files  2 passed (2)
      Tests  11 passed (11)
   Start at  22:44:19
   Duration  1.98s (import 49%, tests 42%, transform 9%)

API_02_VITEST_EXIT=0
```

## 七、批次附加检查

> 本批次共同基线（`HEAD` `732ac2eb24a1ccdcd3052427a20dbe5348702463` + 12 个待提交变更文件，`BUNDLE_SHA256=e67054dc53790af1edc052240e5532b42d306b8f88446c7aa8d1efc34b6a5878`）的附加检查原文归档于本节，`qa_reports/WEB-11-round1.md` §七 引用本节。

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` + `pnpm schema:check` | PASS | 完整日志 `.tmp/workflow/qa-r1-verify.log`，7 阶段退出码全 `0`（见下原文） |
| 公开契约 | PASS | 未改 Zod schema（32 项 schema 一致）；`API-02` 实现 §7.1 `GET /api/v1/courses/:id/lectures/:nodeId`、`POST /api/v1/courses/:id/lectures/:nodeId/rewrite`，未新增 PATCH；`server.ts` 仅增可选 `lectureClient`/`lectureGenerator` 与 `reason` 日志脱敏；`WEB-11` 仅在 `client.ts` 的 `dryRunPlan` 增加可选 `{ silentError }` 参数 |
| 无密钥入库 | PASS | 对 12 个变更文件正则扫描（`sk-` / `AKIA` / `DASHSCOPE_API_KEY=` / `ARK_API_KEY=` / 私钥头 / `ghp_`）命中 `0` 处；报告未打印任何密钥值 |
| ADR-3 包边界 | PASS | 88 个源文件，0 处违规（见下原文） |
| 仓库未改动检查 | PASS | `git status --short` 仅含派工单 12 个待提交文件，临时 `qa_*`（含下划线前缀）DB 测试用户已在 `finally` 清理，无 4273–4276 端口残留 |

**`pnpm verify` + `pnpm schema:check` 阶段退出码原文（`.tmp/workflow/qa-r1-verify.log`）**

```text
=== STAGE: lint ===
STAGE_EXIT[lint]=0
=== STAGE: typecheck ===
STAGE_EXIT[typecheck]=0
=== STAGE: test ===
STAGE_EXIT[test]=0
=== STAGE: check:boundaries ===
STAGE_EXIT[check:boundaries]=0
=== STAGE: check:strict ===
STAGE_EXIT[check:strict]=0
=== STAGE: check:strict --negative ===
STAGE_EXIT[check:strict --negative]=0
=== STAGE: schema:check ===
STAGE_EXIT[schema:check]=0
=== END 2026-12-21T22:40:03.2343050+08:00 ALL_OK=True ===
```

各包测试汇总原文（自 `.tmp/workflow/qa-r1-verify.log` 提取）：

```text
packages/schema test:  Test Files  2 passed (2) / Tests  85 passed (85)
packages/media test:  Test Files  5 passed (5) / Tests  44 passed (44)
packages/docparse test:  Test Files  17 passed (17) / Tests  192 passed (192)
packages/db test:  Test Files  1 passed | 1 skipped (2) / Tests  38 passed | 6 skipped (44)
packages/engine test:  Test Files  14 passed (14) / Tests  207 passed (207)
apps/web test:  Test Files  22 passed (22) / Tests  126 passed (126)
packages/agent test:  Test Files  16 passed (16) / Tests  129 passed (129)
packages/eval test:  Test Files  6 passed (6) / Tests  32 passed (32)
apps/api test:  Test Files  20 passed (20) / Tests  110 passed (110)
root vitest:  Test Files  14 passed (14) / Tests  115 passed (115)
```

**`check:boundaries` 干净 UTF-8 原文**

```text
== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==

[packages/schema] 扫描 13 个源文件，命中 0 处

[packages/engine] 扫描 32 个源文件，命中 0 处

[packages/docparse] 扫描 43 个源文件，命中 0 处

合计：88 个文件，0 处违规（允许范围：0）
BOUNDARIES_EXIT=0
```

**密钥扫描原文**

```text
SECRET_SCAN=CLEAN (0 hits across 12 changed files)
```

**`git status --short` 验收结束前核对原文**

```text
 M apps/api/src/server.ts
 M apps/web/e2e/mock-api-server.mjs
 M apps/web/src/api/client.ts
 M apps/web/src/views/Graph.test.ts
 M apps/web/src/views/Graph.vue
?? apps/api/src/api02.integration.test.ts
?? apps/api/src/lectures.test.ts
?? apps/api/src/routes/lectures.ts
?? apps/web/e2e/web11.spec.ts
?? apps/web/src/components/graph/EdgeEditor.vue
?? apps/web/src/lib/edge-edits.test.ts
?? apps/web/src/lib/edge-edits.ts
```

## 八、规格疑问（可选）

- **疑问 1（AC1 首屏 15s 余量）**：真实 `qwen3.8-flash` 单次调用约 `8.4–19.3 s`。第 3 次干净实测首屏 HTTP 可读 `14,265 ms`（距 `15,000 ms` 仅 `735 ms` 余量）；若单次运行中前三节点恰巧全部触发 S8 第 2 轮定向重写，首屏耗时将超过 `15,000 ms`。当前三次实测均达标，建议后续接入 S1–S12 生产管线时在 `GATE-01` 重点复测多轮稳定性。
- **疑问 2（AC3 与 `lecture_batch` 的去重边界）**：`POST /rewrite` 当前仅按 `checkpoint->>'task' = 'lecture_rewrite'` 去重，当节点仍处于 `lecture_batch` 生成中时提交 `POST /rewrite` 会创建并行任务（实测 `rewriteDuringBatch.sameAsBatchJob=false`）。虽符合 AC3“并发提交两次同节点重写”语义，建议负责人确认是否需要同时互斥在途 `lecture_batch`。
- **疑问 3（生产管线接线）**：`enqueueLectureBatch` 已导出并通过独立调用与真实 PG 验证，但按本轮获批范围尚未接入 `POST /courses/:id/ingest` 完整 S1–S7 管线；接入时需补全端到端触发验证。

## 九、结论摘要（不超过 5 行）

`API-02`（round 1）总判定 **`PASS`**：AC1 在真实 `qwen3.8-flash` + 主金标课程 + 真实 Postgres 下三次实跑均达成首屏 ≤15s 与首批 5 节点 ≤60s（干净 HTTP 200 轮次为 `14,265 ms` / `51,025 ms`，5/5 `verified`、`LectureSchema` 全过）；AC2 非阻塞 `202`/就绪 `200`/跨课并发读 `27 ms` 与跨账号 `404` 均通过；AC3 5 路并发重写去重、完成后可重写、失败保留与重试、取消防覆盖及配额/校验/脱敏全部通过；`pnpm verify` + `pnpm schema:check` + ADR-3 + 密钥扫描全过。非阻塞风险为首屏 15s 余量仅 `735 ms` 及 `rewrite` 与 `lecture_batch` 未互斥，待后续管线接线时跟进。
