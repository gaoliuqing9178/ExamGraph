# 验收报告 · CI-FIX-02

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | CI-FIX-02 |
| feature_title | 清单外 CI E2E 阻塞与连带回归修复 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2027-01-01 / 排期外修复（CI-FIX-02）** |
| 报告生成时间 | 2027-01-01 18:52 |
| 代码基线 | `HEAD=3fff9f92d3368a1c3ad3f5355cd68ba87b2edc39` + 7 个待提交文件（SHA-256 验收前后逐一核对完全一致，见 §七） |
| 验收方 | `QA-CIFIX02-R1` |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | **PASS** | 真实 Postgres 16 上双引擎 `pnpm test:e2e`（`chromium` 22.8s + `webkit` 25.5s）2/2 全通，无 S3/S7 阻塞超时或状态回退；`src/qa01-external-stubs.test.ts` 2/2 与独立 `s3_v2` 格式边界探针（178 页 12 章 77 节点 0 告警）均通过（见 §六 AC1） |
| AC2 | **PASS** | `EXAMGRAPH_PG_TEST=1` 下 `state-concurrency.integration.test.ts` 1/1（80 节点 5 轮并发）与 `api01.integration.test.ts` 11/11 全通；独立黑盒探针证实冷启动 10 路并发零丢更新、90 节点 + 未知节点忽略 + 非法 `updatedAt` 兜底 `now()` 与跨账号 RLS 404 全部成立（见 §六 AC2） |
| AC3 | **PASS** | `s3-nodes.test.ts` 11/11、`cost-control.test.ts` 10/10 与 `EXAMGRAPH_TC_TEST=1` `qa01.testcontainers.test.ts` 4/4（含 `monthlyTokenLimit: 500` `<= 4` 熔断）全通；独立探针证实并发=3 中途停调、零有效节点显式抛 `TOKEN_BUDGET_EXCEEDED`、HTTP 401/402/403 全部 fail-fast（见 §六 AC3） |

## 三、通过 / 失败原因

全部 AC（AC1–AC3）及批次附加检查均已达成，无阻断级或功能级缺陷：

1. **AC1 达成**：
   - **期望**：双引擎 E2E（`chromium` + `webkit`）在真实 Postgres 16 上完整走通 `e2e/full-learning-journey.spec.ts`，无 S3/S7 超时与状态回退；`e2e/qa01-external-stubs.ts` 与 `s3_v2` 紧凑格式兼容。
   - **实际**：`pnpm test:e2e` 2/2 通过（`chromium` `graphReadyMs=5798ms` / `firstLectureReadyMs=5907ms` / `totalDoneMs=14023ms` / `pBefore=0.25 -> pAfter=0.85`；`webkit` `graphReadyMs=5642ms` / `firstLectureReadyMs=5694ms` / `totalDoneMs=12221ms` / `pBefore=0.25 -> pAfter=0.85`）；`qa01-external-stubs.test.ts` 2/2 通过；独立探针验证 178 页真实主金标 PPTX 经真实 S2（含超长章护栏，切 12 章）→ S3（`s3_v2` 紧凑格式）稳定产出 77 节点、0 待补章、0 告警，且 CRLF、多行表格、仅图注页、非连续页码均正常解析。
2. **AC2 达成**：
   - **期望**：`POST /api/v1/courses/:id/state` 在 ≥80 节点并发读改写下零丢更新，`public.user_node_state` 镜像与 `api.user_study_state` 一致，且 RLS、未知节点忽略、非法 `updatedAt` 兜底等既有契约不破坏。
   - **实际**：`apps/api/src/routes/courses.ts:604-646` 在 `withUserContext` 事务内对 `user_study_state:${userId}:${params.id}` 加 `pg_advisory_xact_lock(hashtextextended($1::text, 0))`（覆盖首行冷启动无行可锁窗口，事务提交/回滚自动释放，与全仓 `delete.ts`/`diagrams.ts`/`lectures.ts`/`tts.ts` 命名空间互不冲突）并配合 `SELECT ... FOR UPDATE`，镜像写入改用单条 `unnest(...) JOIN public.nodes` 批量 upsert（`public.nodes` 主键 `(course_id, id)` 保证单次 `ON CONFLICT` 无重复键冲突，自然过滤未知节点）。`state-concurrency.integration.test.ts` 1/1、`api01.integration.test.ts` 11/11 及独立冷启动 10 路并发/90 节点混合未知节点/非法时间兜底/仅未知节点/跨账号 RLS 404 探针全部通过。
3. **AC3 达成**：
   - **期望**：S3 中途触发 `TOKEN_BUDGET_EXCEEDED` 时停调后续章节、保留已抽节点并受控降级，零可用节点时显式抛 `TOKEN_BUDGET_EXCEEDED`，HTTP 401/402/403 仍 fail-fast；`QA-01 AC4` Testcontainers 4/4（含低月额度 500 熔断断言 `<= 4`）全通过；`ingest.ts` 并发调至 3 无副作用。
   - **实际**：`packages/agent/src/stages/s3-nodes.ts:354-364,475-558` 移除 `runChapter` 对 `TOKEN_BUDGET_EXCEEDED` 的直接上抛，由 `isNonRetryableOutputError` 立刻中止单章重试并在 `extractNodes` 置位 `budgetExhausted` 短路后续章节（`attempts: 0`）；全章归并并在 `validateChapterNodes` 证据过滤后若 `nodes.length === 0 && budgetExhausted` 显式抛 `ModelFailure('TOKEN_BUDGET_EXCEEDED')`，同时保留 `isFatalUpstreamError`（401/402/403）即时上抛。`apps/api/src/workers/ingest.ts:885` 将 S3 并发由 4 调至 3（与 `DEFAULT_S3_CONCURRENCY = 3` 对齐），在 `PgLedger` 后置记账语义下防止 12 章课程在首轮并发中越过 `<= 4`（1×S2 + 3×S3）熔断边界，且 `extractNodes` 按原章节顺序遍历 `runs` 保持完全确定性。`s3-nodes.test.ts` 11/11、`cost-control.test.ts` 10/10、`qa01.testcontainers.test.ts` 4/4 与独立并发/401-403/零有效节点探针全部通过。

**非阻塞观察项（P3，不构成 FAIL，供后续迭代参考）**：
1. `e2e/qa01-external-stubs.ts:87`：`parseDocRefs` 在 `s3_v2` 紧凑分支中用 `/^\[([^\s\]]+)(?:\s+[^\]]*)?\]\s*(.*)$/u` 匹配块行。若某个多行正文块的续行本身以方括号开头（如 `[RFC1918] 10.0.0.0/8 ...`），替身会误把 `RFC1918` 识别为 `blockId`（独立探针命中 `fakeBlockIdsInRawStubOutput: [{"page": 2, "blockId": "RFC1918"}]`）。真实主金标 178 页未受影响（0 告警/0 丢节点），且 `validateChapterNodes` 会过滤非法块 ID，但极端合成课件（单块首行为空且次行以 `[...]` 开头）可能被过滤。
2. `packages/agent/src/stages/s3-nodes.ts:357-360,491-495`：当长章（≥8 页）第 1 次尝试获得 1 个有效节点（`bestOutput !== undefined`）、触发欠抽重试第 2 次尝试时命中 `TOKEN_BUDGET_EXCEEDED`，`runChapter` 返回 `{ ok: true, output: bestOutput }`，不会立即置位 `budgetExhausted`，导致下一章仍会执行 1 次被账本拦截的调用后才短路剩余章节（不丢节点，不触发额外上游付费，仅多 1 次本地账本检查）。
3. `packages/agent/src/stages/s3-nodes.ts:538-540`：因 `budgetExhausted` 短路（`attempts: 0`）或因 `isNonRetryableOutputError` 首次即停（`attempts: 1`）的章节，告警文案仍固定写「已重试 2 次」，与实际 `attempts` 字段不一致（属既有文案遗留）。

## 四、复现步骤

```powershell
# 环境：Node v22.20.0 / pnpm 11.1.3 / Docker 29.10.2 / Postgres 16 (localhost:15432) / Windows PowerShell 5.1
Set-Location H:\ExamGraph

# 0. 基线与 SHA-256 核对
git rev-parse HEAD
git status -sb
Get-FileHash -Algorithm SHA256 e2e/qa01-external-stubs.ts, apps/api/src/qa01-external-stubs.test.ts, apps/api/src/routes/courses.ts, apps/api/src/state-concurrency.integration.test.ts, apps/api/src/workers/ingest.ts, packages/agent/src/stages/s3-nodes.ts, packages/agent/src/stages/s3-nodes.test.ts | Format-Table -AutoSize Hash, Path

# 1. AC1：s3_v2 替身兼容测试 + 双引擎 Playwright E2E（串行）
pnpm --filter @examgraph/api test -- src/qa01-external-stubs.test.ts
$env:DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm test:e2e

# 2. AC2：并发状态集成测试 + API-01 集成测试（串行）
$env:EXAMGRAPH_PG_TEST='1'
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm --filter @examgraph/api test -- src/state-concurrency.integration.test.ts
pnpm --filter @examgraph/api test -- src/api01.integration.test.ts

# 3. AC3：S3 单测 + 成本控制单测 + Testcontainers 4/4（串行）
pnpm --filter @examgraph/agent test -- src/stages/s3-nodes.test.ts
pnpm --filter @examgraph/agent test -- src/llm/cost-control.test.ts
$env:EXAMGRAPH_TC_TEST='1'
pnpm --filter @examgraph/api test -- src/qa01.testcontainers.test.ts

# 4. 批次附加检查（严格串行，勿并发）
Remove-Item Env:EXAMGRAPH_PG_TEST, Env:EXAMGRAPH_TC_TEST -ErrorAction SilentlyContinue
pnpm verify
pnpm schema:check
pnpm -r build
$env:EXAMGRAPH_PG_TEST='1'
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm --filter @examgraph/api test
```

**复现稳定性**：本轮全部命令均 1 次通过、无重试、无偶发失败；Playwright 双引擎与 Testcontainers 4/4 均确定性通过。

**最小复现数据**：`data/presets/tcpip-routing-2026/source/TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx`（178 页真实主金标 PPTX）与 `data/fixtures/pptx/minimal.pptx`。

## 五、解决方案

本批 `CI-FIX-02` 全部 AC 与批次附加检查均已 **PASS**，**无需阻断性修复即可进入归档与提交流程**。

针对 §三 记录的 3 项非阻塞 P3 观察，给出可选后续收口方案（不阻塞本批交付）：

**可选优化方案 A（收紧 `s3_v2` 替身块头匹配与 S3 预算边界细节）**
- **改动文件**：
  1. `e2e/qa01-external-stubs.ts`（`parseDocRefs` L87-L95）：仅在 `[...]` 内部满足可选 `kind=`/`role=` 属性格式且首 token 符合块 ID 形态（或排除含空格/纯引用样式）时识别为新块，减少多行正文续行 `[RFC1918]` 类误匹配。
  2. `packages/agent/src/stages/s3-nodes.ts`（`runChapter` L354-L364 与 `extractNodes` L491-L545）：在 `ChapterRun` 成功返回中附加可选 `budgetExhausted?: boolean` 标记（当长章第 2 次欠抽重试因 `TOKEN_BUDGET_EXCEEDED` 回退 `bestOutput` 时一并置位 `budgetExhausted = true`）；并将 L538 告警文案改为按 `run.attempts` 动态输出（如 `attempts === 0` 输出「预算耗尽已跳过」）。
- **回归风险**：极低；仅涉及测试替身正则与告警文案/长章重试边缘短路，不触及任何公开 Schema、API 路由或正常路径行为。
- **预计工作量**：0.5 小时（可并入后续维护单，不必为本批另开轮次）。

**验收复跑清单（如未来实施上述可选优化）**：
- `pnpm --filter @examgraph/api test -- src/qa01-external-stubs.test.ts`
- `pnpm --filter @examgraph/agent test -- src/stages/s3-nodes.test.ts`
- `pnpm verify`

## 六、证据附录

### AC1

**执行命令 1（替身与 S2–S5 紧凑格式守卫）**

```powershell
Set-Location H:\ExamGraph; pnpm --filter @examgraph/api test -- src/qa01-external-stubs.test.ts
```

**真实输出 1**

```text
$ vitest run "src/qa01-external-stubs.test.ts"

 RUN  v5.1.2 H:/ExamGraph/apps/api

 ✓ src/qa01-external-stubs.test.ts (2 tests) 2268ms
   ✓ e2e/qa01-external-stubs 与真实 S2–S5 紧凑格式兼容守卫 (2)
     ✓ 178 页真实主金标 PPTX 经真实 S2(含超长章护栏)→S3(s3_v2)→S4→S5 稳定产出 ≥3 章可发布图谱 2238ms

 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  17:39:05
   Duration  2.71s (tests 89%, import 7%, transform 4%)
```

**执行命令 2（独立 `s3_v2` 格式边界黑盒探针：CRLF、多行表格、仅图注页、非连续页、`[RFC1918]` 续行、178 页真实 PPTX 全章核验）**

```powershell
Set-Location H:\ExamGraph; pnpm exec tsx C:\Users\lx8nb\.gemini\antigravity\brain\803957dd-9710-41b5-b168-2e73272ff161\scratch\probe-ac1.ts
```

**真实输出 2**

```text
{
  "synth": {
    "rawNodes": 3,
    "validNodes": 3,
    "pending": [],
    "warnings": [],
    "fakeBlockIdsInRawStubOutput": [
      {
        "page": 2,
        "blockId": "RFC1918"
      }
    ],
    "page7Covered": true
  },
  "tcpip": {
    "pages": 178,
    "chapters": [
      { "id": "ch1", "from": 1, "to": 25 },
      { "id": "ch2", "from": 26, "to": 41 },
      { "id": "ch3", "from": 42, "to": 59 },
      { "id": "ch4", "from": 60, "to": 84 },
      { "id": "ch5", "from": 85, "to": 93 },
      { "id": "ch6", "from": 94, "to": 104 },
      { "id": "ch7", "from": 105, "to": 118 },
      { "id": "ch8", "from": 119, "to": 134 },
      { "id": "ch9", "from": 135, "to": 145 },
      { "id": "ch10", "from": 146, "to": 157 },
      { "id": "ch11", "from": 158, "to": 167 },
      { "id": "ch12", "from": 168, "to": 178 }
    ],
    "nodes": 77,
    "pendingChapters": [],
    "warnings": []
  }
}
```

**执行命令 3（真实 Postgres 16 双引擎 Playwright E2E）**

```powershell
Set-Location H:\ExamGraph; $env:DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'; $env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'; pnpm test:e2e
```

**真实输出 3**

```text
$ pnpm --filter @examgraph/web exec playwright test -c ../../playwright.config.ts
[WebServer] $ vite "--host" "127.0.0.1" "--port" "4399" "--strictPort"

Running 2 tests using 1 worker

  ok 1 [chromium] › ..\..\e2e\full-learning-journey.spec.ts:31:1 › QA-01 §1.4 完整学习链路（上传 ≥60 页真实 PPTX + 真题 → 计划 → 讲义/听讲/图表/3题练习 → 完成与重排 → 刷新与第二设备恢复） (22.8s)
  ok 2 [webkit] › ..\..\e2e\full-learning-journey.spec.ts:31:1 › QA-01 §1.4 完整学习链路（上传 ≥60 页真实 PPTX + 真题 → 计划 → 讲义/听讲/图表/3题练习 → 完成与重排 → 刷新与第二设备恢复） (25.5s)

  2 passed (58.0s)
```

**真实产物摘录（`test-results/qa01/timings-chromium.json` 与 `timings-webkit.json`）**

```json
{
  "mode": "external-stub",
  "browser": "chromium",
  "courseId": "c_13a5c2c6-5d19-4063-a268-45b4fed839ab",
  "jobId": "j_4ef6f36f-4293-4d67-9aaa-fc256357ef2e",
  "pptxSha256": "f5ed56b9e275a2c1b28a57208f1734bc34c6cbe4011f9e21a8a3a72030dfd89e",
  "firstNodeId": "n-tcp-ip-concepts-and-ip-routing-1-4",
  "pBefore": 0.25,
  "pAfter": 0.85,
  "uploadAcceptedMs": 2140,
  "graphReadyMs": 5798,
  "bannerVisibleMs": 6072,
  "firstLectureReadyMs": 5907,
  "totalDoneMs": 14023,
  "learningCompleteMs": 18887,
  "recoveryCompleteMs": 21344,
  "ciWithin20Min": true,
  "stubWithin12Min": true
}
```

```json
{
  "mode": "external-stub",
  "browser": "webkit",
  "courseId": "c_d5a17704-ad3e-4729-8367-a53789570b15",
  "jobId": "j_55e39fd6-b0b9-4a8e-bd5b-218a81a7f81b",
  "pptxSha256": "f5ed56b9e275a2c1b28a57208f1734bc34c6cbe4011f9e21a8a3a72030dfd89e",
  "firstNodeId": "n-tcp-ip-concepts-and-ip-routing-1-4",
  "pBefore": 0.25,
  "pAfter": 0.85,
  "uploadAcceptedMs": 2158,
  "graphReadyMs": 5642,
  "bannerVisibleMs": 6194,
  "firstLectureReadyMs": 5694,
  "totalDoneMs": 12221,
  "learningCompleteMs": 19863,
  "recoveryCompleteMs": 23729,
  "ciWithin20Min": true,
  "stubWithin12Min": true
}
```

**判定**：**PASS**

---

### AC2

**执行命令 1（80 节点并发读改写集成测试）**

```powershell
Set-Location H:\ExamGraph; $env:EXAMGRAPH_PG_TEST='1'; $env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'; pnpm --filter @examgraph/api test -- src/state-concurrency.integration.test.ts
```

**真实输出 1**

```text
$ vitest run "src/state-concurrency.integration.test.ts"

 RUN  v5.1.2 H:/ExamGraph/apps/api

 ✓ src/state-concurrency.integration.test.ts (1 test) 1316ms
   ✓ POST /api/v1/courses/:id/state 并发防丢更新（需 Postgres） (1)
     ✓ 80 节点课程并发写入 done/nodeStates 与 progress 时零丢更新且同步 user_node_state 1105ms

 Test Files  1 passed (1)
      Tests  1 passed (1)
   Start at  18:42:49
   Duration  5.66s (transform 57%, tests 25%, import 17%, worker 1%)
```

**执行命令 2（API-01 全套集成契约回归）**

```powershell
Set-Location H:\ExamGraph; $env:EXAMGRAPH_PG_TEST='1'; $env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'; pnpm --filter @examgraph/api test -- src/api01.integration.test.ts
```

**真实输出 2**

```text
$ vitest run "src/api01.integration.test.ts"

 RUN  v5.1.2 H:/ExamGraph/apps/api

stderr | src/api01.integration.test.ts > API-01 真实入口集成验收 > AC3 请求级错误与可恢复解析告警在 API 边界正确区分
Warning: Indexing all PDF objects

stderr | src/api01.integration.test.ts > API-01 真实入口集成验收 > AC3 请求级错误与可恢复解析告警在 API 边界正确区分
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

stderr | src/api01.integration.test.ts > API-01 真实入口集成验收 > AC5 双账号隔离：图谱/布局/位图/状态/事件/SSE 越权 404，应用角色 RLS 行隔离
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

stderr | src/api01.integration.test.ts > API-01 真实入口集成验收 > §7.1 图谱章节筛选、页面布局与位图读取、任务取消 204
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

 ✓ src/api01.integration.test.ts (11 tests) 7399ms
   ✓ API-01 真实入口集成验收 (11)
     ✓ AC3 请求级错误与可恢复解析告警在 API 边界正确区分 504ms
     ✓ AC4 multipart 单文件恰好 200 MB 受理、多一字节 413 PAYLOAD_TOO_LARGE 334ms
     ✓ AC1 带 Last-Event-ID 的鉴权重连补发断线事件且续传不重不漏，跨账号拒绝 4312ms
     ✓ AC2 空闲 SSE 按间隔发送 : ping 注释心跳，不占业务事件序号 606ms
     ✓ AC5 按用户限流：5/天创建、3/小时 ingest、60/分一般接口返回 429 487ms
     ✓ AC6 诊断取题投影、服务端判分（显式/默认容差）与状态保存读回 365ms

 Test Files  1 passed (1)
      Tests  11 passed (11)
   Start at  18:43:15
   Duration  8.69s (tests 87%, import 11%, transform 2%)
```

**执行命令 3（独立黑盒探针：冷启动 10 路并发 + 90 节点混合未知节点 + 非法 `updatedAt` 兜底 `now()` + 仅未知节点 + 跨账号 RLS 404）**

```powershell
Set-Location H:\ExamGraph; $env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'; pnpm exec tsx C:\Users\lx8nb\.gemini\antigravity\brain\803957dd-9710-41b5-b168-2e73272ff161\scratch\probe-ac2.ts
```

**真实输出 3**

```text
{
  "coldStart": {
    "all200": true,
    "doneCount": 10,
    "nodeStateCount": 10,
    "progressCount": 10
  },
  "bulkWithUnknownAndInvalidDate": {
    "status": 200,
    "stateNodeCount": 92,
    "mirrorRowCount": 90,
    "hasGhostInMirror": false,
    "n0FallbackMatchesFixedNow": true,
    "n0MirrorP": 0.91,
    "n0MirrorSource": "manual"
  },
  "unknownOnly": {
    "status": 200,
    "mirrorCount": 0
  },
  "crossUserRls": {
    "status": 404,
    "code": "NOT_FOUND"
  }
}
```

**判定**：**PASS**

---

### AC3

**执行命令 1（S3 知识点抽取与预算/失败单测）**

```powershell
Set-Location H:\ExamGraph; pnpm --filter @examgraph/agent test -- src/stages/s3-nodes.test.ts
```

**真实输出 1**

```text
$ vitest run "src/stages/s3-nodes.test.ts"

 RUN  v5.1.2 H:/ExamGraph/packages/agent

 ✓ src/stages/s3-nodes.test.ts (11 tests) 101ms

 Test Files  1 passed (1)
      Tests  11 passed (11)
   Start at  18:43:52
   Duration  813ms (import 44%, transform 39%, tests 16%, worker 1%)
```

**执行命令 2（成本控制单测）**

```powershell
Set-Location H:\ExamGraph; pnpm --filter @examgraph/agent test -- src/llm/cost-control.test.ts
```

**真实输出 2**

```text
$ vitest run "src/llm/cost-control.test.ts"

 RUN  v5.1.2 H:/ExamGraph/packages/agent

 ✓ src/llm/cost-control.test.ts (10 tests) 138ms

 Test Files  1 passed (1)
      Tests  10 passed (10)
   Start at  18:43:58
   Duration  843ms (import 48%, transform 29%, tests 23%, worker 1%)
```

**执行命令 3（独立并发竞态与 401/402/403 fail-fast 黑盒探针）**

```powershell
Set-Location H:\ExamGraph; pnpm exec tsx C:\Users\lx8nb\.gemini\antigravity\brain\803957dd-9710-41b5-b168-2e73272ff161\scratch\probe-ac3.ts
```

**真实输出 3**

```text
{
  "probe1_concurrentBudgetStop": {
    "calls": {
      "S3:ch1": 1,
      "S3:ch2": 1,
      "S3:ch3": 1
    },
    "dispatchedAfterCh2": [],
    "nodes": [
      "Node S3:ch1",
      "Node S3:ch3"
    ],
    "pendingChapters": [
      "ch2",
      "ch4",
      "ch5",
      "ch6"
    ],
    "ch4Attempts": 0
  },
  "probe2_zeroValidNodesAfterEvidenceFilter": {
    "error": "ModelFailure:TOKEN_BUDGET_EXCEEDED",
    "calls": {
      "S3:ch1": 1,
      "S3:ch2": 1
    }
  },
  "probe3_http401_402_403_failFast": {
    "401": {
      "error": "LLM_UPSTREAM_HTTP_401",
      "calls": {
        "S3:ch1": 1
      }
    },
    "402": {
      "error": "LLM_UPSTREAM_HTTP_402",
      "calls": {
        "S3:ch1": 1
      }
    },
    "403": {
      "error": "LLM_UPSTREAM_HTTP_403",
      "calls": {
        "S3:ch1": 1
      }
    }
  },
  "probe4_longChapterRetryBudgetExceeded": {
    "calls": {
      "S3:ch1": 2,
      "S3:ch2": 1
    },
    "nodes": [
      "Long ch1 single node"
    ],
    "pendingChapters": [
      "ch2"
    ]
  }
}
```

**执行命令 4（`QA-01 AC4` Testcontainers 隔离 Postgres 16 4/4）**

```powershell
Set-Location H:\ExamGraph; $env:EXAMGRAPH_TC_TEST='1'; pnpm --filter @examgraph/api test -- src/qa01.testcontainers.test.ts
```

**真实输出 4**

```text
$ vitest run "src/qa01.testcontainers.test.ts"

 RUN  v5.1.2 H:/ExamGraph/apps/api

 ✓ src/qa01.testcontainers.test.ts (4 tests) 88718ms
   ✓ QA-01 AC4 Testcontainers S1–S12 integration & fault injection (4)
     ✓ 正常路径：178 页真实 PPTX 走完 S1–S12，对账精确、临时对象已清、I9/I10 非空成立 13584ms
     ✓ 故障注入 1（模型超时）：S8 抛出 TimeoutError 后自动降级为 degraded 讲义，I10 仍成立 46158ms
     ✓ 故障注入 2（额度/Token 熔断）：极低 monthlyTokenLimit 触发 TOKEN_BUDGET_EXCEEDED，受控降级且不超界 6647ms
     ✓ 故障注入 3（LibreOffice 不可用）：renderDocument 返回 failed 且保留已解析原页、不阻断 S1–S12 11327ms

 Test Files  1 passed (1)
      Tests  4 passed (4)
   Start at  18:44:17
   Duration  91.95s (tests 97%, import 3%)
```

**判定**：**PASS**

---

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| 串行 `pnpm verify` | **PASS** | 退出码 `0`（耗时 `2m5s`）：`eslint .` 0 错误；`tsc --noEmit` + 9 子包 `typecheck` 全部 `Done`；单测汇总 `schema` 2/2 (85)、`media` 8/8 (66)、`docparse` 17/17 (192)、`db` 1 passed / 3 skipped (38 passed / 11 skipped，PG 环境门控)、`engine` 14/14 (207)、`agent` 18/18 (169)、`eval` 6/6 (32)、`web` 32/32 (201)、`api` 19 passed / 14 skipped (89 passed / 62 skipped，PG/TC 门控)、根 `vitest` 14/14 (115)；`check:boundaries` 88 文件 0 违规；`check:strict` 正向 `PASS 根 tsconfig 无错误`；`check:strict --negative` 4/4 探针命中（TS7006/TS18047/TS2532/TS2375） |
| `pnpm schema:check` | **PASS** | 退出码 `0`；输出 `全部 32 个 schema 一致`（BBox .. QuizItemValidated 全部 `PASS 一致`） |
| `pnpm -r build` | **PASS** | 退出码 `0`（耗时 `14s`）；全部 9 个 workspace 包（`schema`/`db`/`engine`/`media`/`docparse`/`eval`/`agent`/`web`/`api`）ESM/Vite 与 DTS 构建全部 `Done` |
| `EXAMGRAPH_PG_TEST=1` 全量 `@examgraph/api` 测试 | **PASS** | 退出码 `0`（耗时 `10.32s`）；`Test Files 32 passed | 1 skipped (33)`、`Tests 147 passed | 4 skipped (151)`（唯一跳过的 1 文件 / 4 测试即 `src/qa01.testcontainers.test.ts`，已在 AC3 单独 `EXAMGRAPH_TC_TEST=1` 4/4 跑通） |
| 验收前后基线与保护路径核验 | **PASS** | 验收前后 `HEAD` 均为 `3fff9f92d3368a1c3ad3f5355cd68ba87b2edc39`，7 个待提交文件 SHA-256 验收前后逐字节一致（见下方原文）；`git status -sb` 确认 `packages/schema`、`packages/docparse`、`packages/db`、`apps/web`、`e2e/full-learning-journey.spec.ts`、`apps/api/src/qa01.testcontainers.test.ts` 均无任何未授权改动 |
| 公开契约（Schema / API 路径 / 包导出） | **PASS** | `packages/schema` 0 改动（32/32 一致）；`apps/api/src/routes/courses.ts` 仅改动 `POST /api/v1/courses/:id/state` 事务内锁与批量镜像 SQL，未改动路径、请求/响应 Schema 或导出；`packages/agent/src/stages/s3-nodes.ts` 与 `apps/api/src/workers/ingest.ts` 未改动任何导出符号与函数签名 |
| 密钥扫描 | **PASS** | 扫描 7 个待提交文件常见密钥/私钥/长 Bearer 模式，`secret_hits=0` |
| ADR-3 包边界 | **PASS** | `pnpm check:boundaries` 扫描 `packages/schema`(13) + `packages/engine`(32) + `packages/docparse`(43) 合计 88 个源文件，命中 `0` 处违规（允许范围 `0`） |

### 附加检查原始输出摘要

**1. 串行 `pnpm verify` 关键原文输出（退出码 `0`）**

```text
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  85 passed (85)
packages/media test:  Test Files  8 passed (8)
packages/media test:       Tests  66 passed (66)
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/db test:  Test Files  1 passed | 3 skipped (4)
packages/db test:       Tests  38 passed | 11 skipped (49)
packages/engine test:  Test Files  14 passed (14)
packages/engine test:       Tests  207 passed (207)
packages/agent test:  Test Files  18 passed (18)
packages/agent test:       Tests  169 passed (169)
packages/eval test:  Test Files  6 passed (6)
packages/eval test:       Tests  32 passed (32)
apps/web test:  Test Files  32 passed (32)
apps/web test:       Tests  201 passed (201)
apps/api test:  Test Files  19 passed | 14 skipped (33)
apps/api test:       Tests  89 passed | 62 skipped (151)
 Test Files  14 passed (14)
      Tests  115 passed (115)
合计：88 个文件，0 处违规（允许范围：0）
PASS  根 tsconfig 无错误
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
```

**2. `EXAMGRAPH_PG_TEST=1` 全量 `@examgraph/api` 测试汇总原文（退出码 `0`）**

```text
 Test Files  32 passed | 1 skipped (33)
      Tests  147 passed | 4 skipped (151)
   Start at  18:48:32
   Duration  10.32s (tests 64%, import 34%, transform 2%, worker 1%)
```

**3. 验收后基线 `HEAD`、SHA-256 与密钥扫描原文（与验收前完全一致）**

```text
=== AFTER HEAD & STATUS ===
3fff9f92d3368a1c3ad3f5355cd68ba87b2edc39
## dev...origin/dev
 M apps/api/src/routes/courses.ts
 M apps/api/src/workers/ingest.ts
 M e2e/qa01-external-stubs.ts
 M packages/agent/src/stages/s3-nodes.test.ts
 M packages/agent/src/stages/s3-nodes.ts
?? VERIFICATION.txt
?? apps/api/src/qa01-external-stubs.test.ts
?? apps/api/src/state-concurrency.integration.test.ts
?? docs/ROLLBACK-handoff-resolved.sh
?? docs/handoff-resolved.diff
?? docs/handoff-resolved.md
=== AFTER SHA-256 ===
4F47D42C066E6AE476815168F48A9EFEBEB6EC7E335248D3907668768DF28789 H:\ExamGraph\e2e\qa01-external-stubs.ts
592BDF8BDC1089DDAA38F4C90AA287299C9E460B88F58649E043312460945810 H:\ExamGraph\apps\api\src\qa01-external-stubs.test.ts
B0DE56FF93595F9CA042A30A8D17F772C4E09A7A590E99FF3A4549D1851F37FC H:\ExamGraph\apps\api\src\routes\courses.ts
7D35A34AA4B05F603D8B38853C66650F286F912203A3E50ADD4B8B01A7262D52 H:\ExamGraph\apps\api\src\state-concurrency.integration.test.ts
9C4EED356EE72178AC2F6ACB85499F8EF94326AEDF90E4817016FB0548025EA6 H:\ExamGraph\apps\api\src\workers\ingest.ts
30CB7363664769A2C7DBD90F6EE705E771C98D35A7640485331C00424CE77772 H:\ExamGraph\packages\agent\src\stages\s3-nodes.ts
B2BEF6B28883C7547117D185D5899339E1804D1603B10A01D89DBE0C8C294922 H:\ExamGraph\packages\agent\src\stages\s3-nodes.test.ts
=== SECRET SCAN (7 FILES) ===
secret_hits=0
```

## 八、规格疑问（可选）

无规格冲突。

## 九、结论摘要（不超过 5 行）

`CI-FIX-02`（round 1）在冻结基线 `HEAD=3fff9f92` + 7 个待提交文件上独立验收 **PASS**：AC1 双引擎 Playwright E2E（Chromium 22.8s / WebKit 25.5s）与 `s3_v2` 紧凑格式守卫全过；AC2 80+ 节点并发读改写与镜像同步/RLS/冷启动/异常兜底全过；AC3 S3 预算受控降级、零节点显式抛错、HTTP 401/402/403 fail-fast 与 Testcontainers 4/4（含低月额度 500 `<= 4` 熔断）全过；串行 `pnpm verify`、`schema:check`（32/32）、`pnpm -r build` 及 `EXAMGRAPH_PG_TEST=1` `@examgraph/api` 全量（32 passed / 1 skipped, 147 passed）均退出 0，前后基线 SHA-256 完全一致。另登记 3 项非阻塞 P3 观察项，本批可按流程归档提交。
