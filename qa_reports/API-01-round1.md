# 验收报告 · API-01

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | API-01 |
| feature_title | 课程创建、文档上传、任务启动、SSE 事件流、断线重放、限流与配额 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-15 / T6** |
| 报告生成时间 | 2026-12-15 16:50 |
| 代码基线 | dev HEAD `3111721a1fdb28947e7f9a7900b0a13bddf3641a` + 待提交变更（`M .env.example, apps/api/src/db.ts, apps/api/src/server.ts, apps/api/src/workers/ledger.ts, docs/handoff.md, packages/db/drizzle/meta/_journal.json, packages/db/src/schema.ts`；`?? apps/api/src/*.ts, apps/api/src/routes/, packages/db/drizzle/0001_api01.sql` 等，以 `git status --porcelain` 为准） |
| 验收方 | qa-api01-r1（独立验收子代理） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 断线前/在线/断线期间/重连后事件按 seq 1–7 完整、有序、无重复补发，与 `job_events` 逐项一致；跨账号 404、匿名 401、非法 `Last-Event-ID` 400，畸形/未知事件被 Zod 跳过（见 §六 AC1）。 |
| AC2 | PASS | 真实默认配置下空闲 SSE 原始字节流捕获到 `: ping\n\n` 两次，首次 15056 ms、间隔 15055 ms（≈15 s），注释帧无 `id:`；随后业务事件 `id: 1` 未因心跳偏移（见 §六 AC2）。 |
| AC3 | PASS | 实际入口分别得到 400 `INVALID_PAYLOAD`、415 `UNSUPPORTED_FORMAT`、429 `RATE_LIMITED`（含 `Retry-After`），统一错误体齐备；坏 PDF 422；2 页含无文本层页的 PDF 返回 202 且 `parse_status=degraded` 带 `ocr_degraded` 诊断，不整份 415（见 §六 AC3）。 |
| AC4 | PASS | 文本 JSON 精确 8388608 B 受理 202、8388609 B 返回 413 `PAYLOAD_TOO_LARGE`；multipart 单文件精确 209715200 B 受理 202 并落盘为同样大小，209715201 B 返回 413 且不落库（见 §六 AC4）。 |
| AC5 | PASS | 双账号越权读图谱/布局/位图/题库/状态/事件/取消/ingest 均 404 且无标记泄漏；`examgraph_app`（无 BYPASSRLS）+ `app.user_id` 行隔离与 21 张表 RLS 实测通过；5/天、3/小时、60/分与月额度 422 均按 §7.3 返回；8 个正文标记在服务端日志中命中数均为 0（见 §六 AC5）。 |
| AC6 | PASS | `usage/chapter/nodeId` 取题只返回本课诊断题且答前投影省略 `answerKey/explanation/numericTolerance`（含标准答案 200 的默认/显式容差题）；`/grade` 按默认容差 2 与显式容差 0.5 正确判分（边界含等号）；状态增量保存、DB 同步、新进程读回及重新取题/判分一致（见 §六 AC6）。 |

> 总判定规则：全部 AC 为 PASS 且附加检查全过 → `PASS`。

## 三、通过 / 失败原因

全部 AC 达成，无 FAIL/BLOCKED。

- AC1：断线期间已知事件与在线新增事件在重连后只补发游标之后，完整重放与原始 `job_events` 的 `(seq, type, payload)` 逐项一致，序列 `[1,2,3,4,5,6,7]` 递增无重复；其他账号重放返回 404。
- AC2：不注入测试心跳间隔，真实服务端默认配置下捕获原始 `text/event-stream`：首个 `: ping\n\n` 在 15056 ms，第二个在 30111 ms（间隔 15055 ms），心跳帧不含 `id:`，后续合法事件以 `id: 1` 开始。
- AC3：无效载荷/非法 JSON 400 `INVALID_PAYLOAD`（retryable=false）；`.ppt`/坏 PPTX 415 `UNSUPPORTED_FORMAT`（retryable=false）；第 6 次创建课程 429 `RATE_LIMITED`（retryable=true，`Retry-After: 86400`）；坏 PDF 422 `PARSE_FAILED`；可局部解析 PDF 202 并入库 `parse_status=degraded`、`diagnostics=[{"code":"ocr_degraded",...}]`。
- AC4：文本 8 MB 精确边界与 +1 字节、multipart 单文件 200 MB 精确边界与 +1 字节均按预期；200 MB 精确请求落盘文件字节数为 209715200，+1 字节请求后文档数保持 1（未新增）。
- AC5：A 授权读取全部 200（图谱/布局/位图/题库/状态/SSE/签名 PDF），B 全部 404；应用角色下 A 仅见自己的 14 类表记录，B 仅见自己的课程与节点，空 `app.user_id` 全部为空；限流 5→429、3→429、60→429；Token/TTS 月额度 422 含 `2027-01-01T00:00:00.000Z` 恢复时间，未超限 202；服务端日志 215+ 行、106 条 incoming request 中标记命中全 0、无 Bearer/token 泄漏。
- AC6：`GET /quiz?usage=diagnostic&chapter=ch1` 仅 q1/q2 且无三个敏感字段；ch2 仅 q3 无 `numericTolerance`/`0.5`；默认容差 key=200 实测 `202`/`198` 正确、`202.0001`/`197.9999` 错误；显式容差 0.5 实测 `200.5`/`199.5` 正确、`200.5001`/`199.4999` 错误；状态 patch 合并、DB 持久化、第二实例读回一致并可继续取题/判分。

## 四、复现步骤

> 环境：Windows 11 + Git Bash、Node 22、pnpm 11；Docker Compose 的 `examgraph-postgres` / `examgraph-silo` / LibreOffice 已 healthy；本地库 `postgresql://examgraph:examgraph_dev@localhost:5432/examgraph` 已应用 `0001_api01.sql`。
> 本次验收在忽略目录 `.tmp/qa-api01/` 放置独立复验脚本（不修改仓库源码/测试/规格）；脚本从 `.env.example` 读取 `DATABASE_URL`，以真实进程启动 Fastify（默认本地对象存储 `.tmp/api-objects`），测试结束后清理自己创建的用户与课程对象目录。以下命令逐字可复制执行。

```bash
cd H:/ExamGraph

# 前置：依赖服务与迁移（幂等）
docker compose ps
pnpm db:migrate

# 批次附加检查：全量 verify（开启 Postgres 集成门控）与 schema 一致性
EXAMGRAPH_PG_TEST=1 pnpm verify
pnpm schema:check

# AC1：Last-Event-ID 重连补发、断线/在线事件、跨账号拒绝、畸形事件跳过
node .tmp/qa-api01/ac1.mjs

# AC2：真实默认配置 15 秒注释心跳（真实耗时约 31 秒，原始 HTTP 字节流与时间戳）
node .tmp/qa-api01/ac2.mjs

# AC3：400/415/429/422 统一错误与可恢复降级 202
node .tmp/qa-api01/ac3.mjs

# AC4：文本 8 MB、单文件 200 MB 的恰好上限与 +1 字节边界
node .tmp/qa-api01/ac4.mjs

# AC5：双账号隔离、应用角色 RLS、限流、月额度、日志脱敏
node .tmp/qa-api01/ac5.mjs

# AC6：quiz 投影、服务端容差判分、状态增量保存与新实例恢复
node .tmp/qa-api01/ac6.mjs

# 任务级核对：§7.1 路由、scanned/isScanned、image 上传/枚举、签名 URL、图谱章节筛选、DELETE job、16+5 表
node .tmp/qa-api01/tasks.mjs
node node_modules/tsx/dist/cli.mjs .tmp/qa-api01/append-check.ts
```

**复现稳定性**：每次必现。AC2 的心跳时间基于真实定时器，允许调度抖动，本次实测首跳 15056 ms、次跳间隔 15055 ms；其余断言为确定性状态/字节级比对。AC4 的 200 MB 精确上传与 +1 字节拒绝、AC5 的限流计数均与进程内状态和数据库初始状态无关（每次脚本使用唯一 subject 与 course）。

**最小复现数据**：脚本内按需生成最小合法 PDF（1 页文本、2 页含空白页的降级 PDF）、PNG 头、合法/非法 multipart 载荷；无需额外夹具。

## 五、解决方案

不适用：本轮 6 条 AC 与批次附加检查全部 PASS，无 FAIL/BLOCKED 修复项。后续若回归，按 §四 命令复跑即可；回归清单为 AC1–AC6 及 `EXAMGRAPH_PG_TEST=1 pnpm verify`、`pnpm schema:check`。

## 六、证据附录

### AC1

**执行命令**

```bash
cd H:/ExamGraph && node .tmp/qa-api01/ac1.mjs > .tmp/qa-api01/ac1.out 2>&1; code=$?; echo "EXIT=$code"; cat .tmp/qa-api01/ac1.out
```

**真实输出**

```text
EXIT=0
CHECK create_course_A: PASS :: {"status":201,"body":"{\"courseId\":\"c_02e88388-b357-4a03-888b-5c292d333059\"}"}
CHECK create_course_B: PASS :: {"status":201}
CHECK ingest: PASS :: {"status":202,"body":"{\"jobId\":\"j_2a5f31ab-627e-4f4f-a96e-33f4de5beee7\"}"}
CHECK first_reconnect_status: PASS :: {"status":200,"contentType":"text/event-stream; charset=utf-8"}
CHECK first_reconnect_replays_2_3: PASS :: ["2","3"]
CHECK online_event_4_arrives: PASS :: {"ids":["2","3","4"],"raws":["event: stage\nid: 2\ndata: {\"stage\":\"S2\",\"status\":\"running\",\"progress\":0.2}","event: checkpoint\nid: 3\ndata: {\"stage\":\"S3\",\"usage\":{\"prompt\":10,\"completion\":5},\"payload\":{\"step\":\"x\"}}","event: node_added\nid: 4\ndata: {\"node\":{\"id\":\"n1\",\"title\":\"节点一\",\"chapterId\":\"ch1\"}}"]}
CHECK second_reconnect_status: PASS :: 200
CHECK second_reconnect_replays_5_6_then_7: PASS :: {"ids":["5","6","7"],"raws":["event: asset_ready\nid: 5\ndata: {\"kind\":\"audio\",\"nodeId\":\"n1\",\"url\":\"/api/v1/audio/1\",\"durationMs\":10}","event: asset_failed\nid: 6\ndata: {\"kind\":\"diagram\",\"nodeId\":\"n2\",\"reason\":\"anchor_validation_failed\",\"degraded\":true}","event: done\nid: 7\ndata: {\"courseId\":\"c_02e88388-b357-4a03-888b-5c292d333059\",\"cost\":{\"chars\":2,\"tokens\":1},\"stats\":{\"pages\":1}}"]}
CHECK full_replay_matches_job_events: PASS :: {"db":[{"seq":1,"type":"stage","payload":{"stage":"S1","status":"running","message":"断线前事件 1","progress":0.1}},{"seq":2,"type":"stage","payload":{"stage":"S2","status":"running","progress":0.2}},{"seq":3,"type":"checkpoint","payload":{"stage":"S3","usage":{"prompt":10,"completion":5},"payload":{"step":"x"}}},{"seq":4,"type":"node_added","payload":{"node":{"id":"n1","title":"节点一","chapterId":"ch1"}}},{"seq":5,"type":"asset_ready","payload":{"url":"/api/v1/audio/1","kind":"audio","nodeId":"n1","durationMs":10}},{"seq":6,"type":"asset_failed","payload":{"kind":"diagram","nodeId":"n2","reason":"anchor_validation_failed","degraded":true}},{"seq":7,"type":"done","payload":{"cost":{"chars":2,"tokens":1},"stats":{"pages":1},"courseId":"c_02e88388-b357-4a03-888b-5c292d333059"}}],"stream":[{"id":"1","event":"stage","data":{"stage":"S1","status":"running","message":"断线前事件 1","progress":0.1}},{"id":"2","event":"stage","data":{"stage":"S2","status":"running","progress":0.2}},{"id":"3","event":"checkpoint","data":{"stage":"S3","usage":{"prompt":10,"completion":5},"payload":{"step":"x"}}},{"id":"4","event":"node_added","data":{"node":{"id":"n1","title":"节点一","chapterId":"ch1"}}},{"id":"5","event":"asset_ready","data":{"kind":"audio","nodeId":"n1","url":"/api/v1/audio/1","durationMs":10}},{"id":"6","event":"asset_failed","data":{"kind":"diagram","nodeId":"n2","reason":"anchor_validation_failed","degraded":true}},{"id":"7","event":"done","data":{"courseId":"c_02e88388-b357-4a03-888b-5c292d333059","cost":{"chars":2,"tokens":1},"stats":{"pages":1}}}]}
CHECK seq_strictly_increasing_no_duplicates: PASS :: ["1","2","3","4","5","6","7"]
CHECK other_account_cannot_replay_404: PASS :: {"status":404,"body":"{\"error\":{\"code\":\"NOT_FOUND\",\"message\":\"资源不存在\",\"retryable\":false}}"}
CHECK anonymous_rejected_401: PASS :: {"status":401,"body":"{\"error\":{\"code\":\"UNAUTHORIZED\",\"message\":\"未登录或凭据无效\",\"retryable\":false}}"}
CHECK invalid_last_event_id_400: PASS :: {"status":400,"body":"{\"error\":{\"code\":\"INVALID_PAYLOAD\",\"message\":\"Last-Event-ID 必须是非负整数序号\",\"retryable\":false}}"}
CHECK malformed_and_unknown_events_skipped_by_zod: PASS :: {"receivedIds":["10"],"raws":["event: warning\nid: 10\ndata: {\"code\":\"W2\",\"message\":\"合法告警\"}"]}
RESULT PASS
```

**判定**：PASS（事件顺序递增、无漏发/重复；完整重放与原始 `job_events` 逐项一致；跨账号 404 不可重放；畸形事件先过 Zod 被跳过）

### AC2

**执行命令**

```bash
cd H:/ExamGraph && node .tmp/qa-api01/ac2.mjs > .tmp/qa-api01/ac2.out 2>&1; code=$?; echo "EXIT=$code"; cat .tmp/qa-api01/ac2.out
```

**真实输出**

```text
EXIT=0
CHECK create_course: PASS :: {"status":201,"body":"{\"courseId\":\"c_89ac501b-17b1-4a5b-a144-c233abbc141e\"}"}
CHECK ingest: PASS :: {"status":202,"body":"{\"jobId\":\"j_9c8dab35-4cca-4a70-9d54-8f474c837609\"}"}
CHECK sse_open: PASS :: {"status":200,"contentType":"text/event-stream; charset=utf-8","responseHeadersAtMs":10}
WAITING_FOR_2_HEARTBEATS (wall clock ~30s, default interval 15000ms)
RAW_CHUNKS [{"at":15056,"text":": ping\n\n"},{"at":30111,"text":": ping\n\n"}]
HEARTBEAT_FRAMES [{"kind":"heartbeat","raw":": ping","at":15056},{"kind":"heartbeat","raw":": ping","at":30111}]
CHECK heartbeat_frames_are_comment_ping: PASS :: [": ping",": ping"]
CHECK first_heartbeat_about_15s: PASS :: {"firstAtMs":15056}
CHECK heartbeat_interval_about_15s: PASS :: {"firstAtMs":15056,"secondAtMs":30111,"gapMs":15055}
CHECK wire_format_ping_blank_line: PASS :: [{"at":15056,"text":": ping\n\n"},{"at":30111,"text":": ping\n\n"}]
CHECK heartbeats_have_no_business_id: PASS :: [": ping",": ping"]
CHECK no_business_events_before_insert: PASS :: 2
EVENT_FRAMES [{"kind":"event","raw":"event: stage\nid: 1\ndata: {\"stage\":\"S1\",\"status\":\"running\",\"progress\":0}","at":30173,"event":"stage","id":"1","data":"{\"stage\":\"S1\",\"status\":\"running\",\"progress\":0}"}]
CHECK business_event_id_starts_at_1_after_heartbeats: PASS :: [{"kind":"event","raw":"event: stage\nid: 1\ndata: {\"stage\":\"S1\",\"status\":\"running\",\"progress\":0}","at":30173,"event":"stage","id":"1","data":"{\"stage\":\"S1\",\"status\":\"running\",\"progress\":0}"}]
RESULT PASS
```

**判定**：PASS（真实默认配置捕获 `: ping\n\n` 注释心跳，时间戳 15056/30111 ms，间隔 15055 ms，不占业务事件 ID）

### AC3

**执行命令**

```bash
cd H:/ExamGraph && node .tmp/qa-api01/ac3.mjs > .tmp/qa-api01/ac3.out 2>&1; code=$?; echo "EXIT=$code"; cat .tmp/qa-api01/ac3.out
```

**真实输出**

```text
EXIT=0
CHECK create_course: PASS :: {"status":201,"body":"{\"courseId\":\"c_89137f63-bd78-4a84-8b49-527c278b7e82\"}"}
INVALID_SCHEMA {"status":400,"contentType":"application/json; charset=utf-8","body":{"error":{"code":"INVALID_PAYLOAD","message":"请求参数不符合契约","retryable":false,"details":{"issues":[{"path":"licenseAck","code":"invalid_value"}]}}},"hasUnifiedShape":true}
CHECK invalid_payload_400_INVALID_PAYLOAD: PASS :: {"status":400,"contentType":"application/json; charset=utf-8","body":{"error":{"code":"INVALID_PAYLOAD","message":"请求参数不符合契约","retryable":false,"details":{"issues":[{"path":"licenseAck","code":"invalid_value"}]}}},"hasUnifiedShape":true}
INVALID_JSON {"status":400,"contentType":"application/json; charset=utf-8","body":{"error":{"code":"INVALID_PAYLOAD","message":"请求参数不符合契约","retryable":false}},"hasUnifiedShape":true}
CHECK malformed_json_400_INVALID_PAYLOAD: PASS :: {"status":400,"contentType":"application/json; charset=utf-8","body":{"error":{"code":"INVALID_PAYLOAD","message":"请求参数不符合契约","retryable":false}},"hasUnifiedShape":true}
LEGACY_PPT {"status":415,"contentType":"application/json; charset=utf-8","body":{"error":{"code":"UNSUPPORTED_FORMAT","message":"文件可能已损坏或为 .ppt 旧格式（请另存为 .pptx）","retryable":false,"details":{"reason":"legacy_ppt","detail":"文件可能已损坏或为 .ppt 旧格式（请另存为 .pptx）"}}},"hasUnifiedShape":true}
CHECK legacy_ppt_415_UNSUPPORTED_FORMAT: PASS :: {"status":415,"contentType":"application/json; charset=utf-8","body":{"error":{"code":"UNSUPPORTED_FORMAT","message":"文件可能已损坏或为 .ppt 旧格式（请另存为 .pptx）","retryable":false,"details":{"reason":"legacy_ppt","detail":"文件可能已损坏或为 .ppt 旧格式（请另存为 .pptx）"}}},"hasUnifiedShape":true}
CORRUPT_PPTX {"status":415,"contentType":"application/json; charset=utf-8","body":{"error":{"code":"UNSUPPORTED_FORMAT","message":"文件可能已损坏或为 .ppt 旧格式（请另存为 .pptx）","retryable":false,"details":{"reason":"corrupt_zip","detail":"文件可能已损坏或为 .ppt 旧格式（请另存为 .pptx）（ZIP 解包失败：invalid zip data）"}}},"hasUnifiedShape":true}
CHECK corrupt_package_415_UNSUPPORTED_FORMAT: PASS :: {"status":415,"contentType":"application/json; charset=utf-8","body":{"error":{"code":"UNSUPPORTED_FORMAT","message":"文件可能已损坏或为 .ppt 旧格式（请另存为 .pptx）","retryable":false,"details":{"reason":"corrupt_zip","detail":"文件可能已损坏或为 .ppt 旧格式（请另存为 .pptx）（ZIP 解包失败：invalid zip data）"}}},"hasUnifiedShape":true}
CORRUPT_PDF {"status":422,"contentType":"application/json; charset=utf-8","body":{"error":{"code":"PARSE_FAILED","message":"PDF 文件无法解析，可能已损坏或受密码保护","retryable":false,"details":{"reason":"invalid_pdf","detail":"PDF 打开失败：Invalid PDF structure."}}},"hasUnifiedShape":true}
CHECK corrupt_pdf_422_PARSE_FAILED: PASS :: {"status":422,"contentType":"application/json; charset=utf-8","body":{"error":{"code":"PARSE_FAILED","message":"PDF 文件无法解析，可能已损坏或受密码保护","retryable":false,"details":{"reason":"invalid_pdf","detail":"PDF 打开失败：Invalid PDF structure."}}},"hasUnifiedShape":true}
RATE_LIMITED {"status":429,"contentType":"application/json; charset=utf-8","body":{"error":{"code":"RATE_LIMITED","message":"请求过于频繁，请稍后重试","retryable":true,"details":{"bucket":"courseCreate","limit":5,"retryAfterSeconds":86400}}},"hasUnifiedShape":true,"retryAfterHeader":"86400"}
RATE_LIMITED_PRECEDING_STATUSES [201,201,201,201,201]
CHECK rate_limited_429_RATE_LIMITED_retryable: PASS :: {"status":429,"contentType":"application/json; charset=utf-8","body":{"error":{"code":"RATE_LIMITED","message":"请求过于频繁，请稍后重试","retryable":true,"details":{"bucket":"courseCreate","limit":5,"retryAfterSeconds":86400}}},"hasUnifiedShape":true,"retryAfterHeader":"86400"}
CHECK rate_limit_preceding_5_succeeded: PASS :: [201,201,201,201,201]
DEGRADED_UPLOAD {"status":202,"body":{"docId":"d_4464785a-2e15-4ce6-a3c6-43d9e8f0aebd","uploadUrl":"/api/v1/files/eyJjb3Vyc2VJZCI6ImNfODkxMzdmNjMtYmQ3OC00YTg0LThiNDktNTI3YzI3OGI3ZTgyIiwiZG9jSWQiOiJkXzQ0NjQ3ODVhLTJlMTUtNGNlNi1hM2M2LTQzZDllOGYwYWViZCIsImV4cCI6MTc5NzMyNDQyNH0.5OMqPn6yy9Oid-gPqeSpC5KEaexEGCUzTFF0Lpkm334"},"contentType":"application/json; charset=utf-8"}
CHECK degraded_upload_202_not_415: PASS :: {"status":202,"body":{"docId":"d_4464785a-2e15-4ce6-a3c6-43d9e8f0aebd","uploadUrl":"/api/v1/files/eyJjb3Vyc2VJZCI6ImNfODkxMzdmNjMtYmQ3OC00YTg0LThiNDktNTI3YzI3OGI3ZTgyIiwiZG9jSWQiOiJkXzQ0NjQ3ODVhLTJlMTUtNGNlNi1hM2M2LTQzZDllOGYwYWViZCIsImV4cCI6MTc5NzMyNDQyNH0.5OMqPn6yy9Oid-gPqeSpC5KEaexEGCUzTFF0Lpkm334"}}
DEGRADED_DB_ROW {"kind":"pdf","pages":2,"parse_status":"degraded","diagnostics":[{"code":"ocr_degraded","message":"该页无可用文本层或已标记为扫描页"}],"scanned":false}
CHECK degraded_row_has_diagnostics: PASS :: {"kind":"pdf","pages":2,"parse_status":"degraded","diagnostics":[{"code":"ocr_degraded","message":"该页无可用文本层或已标记为扫描页"}],"scanned":false}
RESULT PASS
```

**判定**：PASS（无效载荷 400、旧格式/坏包 415、限流 429、坏 PDF 422 与 §7.3 统一错误体一致；可局部解析文件 202 + degraded 诊断）

### AC4

**执行命令**

```bash
cd H:/ExamGraph && node .tmp/qa-api01/ac4.mjs > .tmp/qa-api01/ac4.out 2>&1; code=$?; echo "EXIT=$code"; cat .tmp/qa-api01/ac4.out
```

**真实输出**

```text
EXIT=0
CHECK create_course: PASS :: {"status":201,"body":"{\"courseId\":\"c_43e9ab9f-8158-463a-b3f3-c335c553e593\"}"}
TEXT_BYTES {"exact":8388608,"over":8388609}
CHECK text_exact_8mb_accepted_202: PASS :: {"status":202,"body":{"jobId":"j_c2f07b9b-54c8-44a1-a92c-abe89d4d479a"}}
CHECK text_over_8mb_plus_1_rejected_413: PASS :: {"status":413,"body":{"error":{"code":"PAYLOAD_TOO_LARGE","message":"请求体超过大小上限","retryable":false}}}
FILE_LIMIT_BYTES 209715200
UPLOAD_STREAM_WRITTEN {"fileName":"exact-200mb.pdf","fileSize":209715200,"totalBytes":209715488,"writeMs":215}
FILE_EXACT_RESULT {"status":202,"body":{"docId":"d_03f48180-2915-4d00-89d9-b913f7290729","uploadUrl":"/api/v1/files/eyJjb3Vyc2VJZCI6ImNfNDNlOWFiOWYtODE1OC00NjNhLWIzZjMtYzMzNWM1NTNlNTkzIiwiZG9jSWQiOiJkXzAzZjQ4MTgwLTI5MTUtNGQwMC04OWQ5LWI5MTNmNzI5MDcyOSIsImV4cCI6MTc5NzMyNDQ0MH0.7RxSpbgiXgQtNOAA3vnOAcqoKpmOZKALLVrBP-b5IzU"}}
CHECK file_exact_200mb_accepted_202: PASS :: {"status":202,"body":{"docId":"d_03f48180-2915-4d00-89d9-b913f7290729","uploadUrl":"/api/v1/files/eyJjb3Vyc2VJZCI6ImNfNDNlOWFiOWYtODE1OC00NjNhLWIzZjMtYzMzNWM1NTNlNTkzIiwiZG9jSWQiOiJkXzAzZjQ4MTgwLTI5MTUtNGQwMC04OWQ5LWI5MTNmNzI5MDcyOSIsImV4cCI6MTc5NzMyNDQ0MH0.7RxSpbgiXgQtNOAA3vnOAcqoKpmOZKALLVrBP-b5IzU"}}
FILE_EXACT_DB_ROW {"id":"d_03f48180-2915-4d00-89d9-b913f7290729","kind":"pdf","filename":"exact-200mb.pdf","pages":0,"parse_status":"pending","storage_key":"c_43e9ab9f-8158-463a-b3f3-c335c553e593/source/d_03f48180-2915-4d00-89d9-b913f7290729.pdf"}
FILE_EXACT_STORED {"path":"H:\\ExamGraph\\.tmp\\api-objects\\c_43e9ab9f-8158-463a-b3f3-c335c553e593\\source\\d_03f48180-2915-4d00-89d9-b913f7290729.pdf","bytes":209715200}
CHECK file_exact_stored_200mb_row: PASS :: {"row":{"id":"d_03f48180-2915-4d00-89d9-b913f7290729","kind":"pdf","filename":"exact-200mb.pdf","pages":0,"parse_status":"pending","storage_key":"c_43e9ab9f-8158-463a-b3f3-c335c553e593/source/d_03f48180-2915-4d00-89d9-b913f7290729.pdf"},"stored":{"path":"H:\\ExamGraph\\.tmp\\api-objects\\c_43e9ab9f-8158-463a-b3f3-c335c553e593\\source\\d_03f48180-2915-4d00-89d9-b913f7290729.pdf","bytes":209715200}}
UPLOAD_STREAM_WRITTEN {"fileName":"over-200mb.pdf","fileSize":209715201,"totalBytes":209715488,"writeMs":231}
FILE_OVER_RESULT {"status":413,"body":{"error":{"code":"PAYLOAD_TOO_LARGE","message":"单文件超过 200 MB 上限","retryable":false,"details":{"limitBytes":209715200}}}}
CHECK file_over_200mb_plus_1_rejected_413: PASS :: {"status":413,"body":{"error":{"code":"PAYLOAD_TOO_LARGE","message":"单文件超过 200 MB 上限","retryable":false,"details":{"limitBytes":209715200}}}}
CHECK file_over_not_persisted: PASS :: {"n":1}
RESULT PASS
```

**判定**：PASS（8 MB 文本与 200 MB 单文件恰好上限受理，多 1 字节返回 413 `PAYLOAD_TOO_LARGE`）

### AC5

**执行命令**

```bash
cd H:/ExamGraph && node .tmp/qa-api01/ac5.mjs > .tmp/qa-api01/ac5.out 2>&1; code=$?; echo "EXIT=$code"; cat .tmp/qa-api01/ac5.out
```

**真实输出**

```text
EXIT=0
CHECK create_course_A: PASS :: {"status":201}
CHECK create_course_B: PASS :: {"status":201}
CHECK A_upload_pdf_202: PASS :: {"status":202,"docId":"d_960c8962-4b89-4215-aec2-5112f4f8d793"}
A_UPLOAD_DB_META {"kind":"pdf","pages":1,"parse_status":"uploaded","scanned":true}
CHECK A_scanned_marker_persisted: PASS :: {"kind":"pdf","pages":1,"parse_status":"uploaded","scanned":true}
CHECK A_state_write_200: PASS :: {"status":200}
CHECK A_ingest_202: PASS :: {"status":202}
CHECK A_events_204: PASS :: {"status":204,"body":""}
CHECK A_graph_200: PASS :: {"status":200,"nodeIds":["nA1_ee690a64","nA2_ee690a64"]}
CHECK A_doc_pages_200: PASS :: {"status":200,"blocks":[{"id":"L1","text":"marker A private layout MARKER_FILETEXT_ee690a64","kind":"text","order":0}]}
CHECK A_bitmap_200_image_webp: PASS :: {"status":200,"contentType":"image/webp","bytes":36}
CHECK A_state_200: PASS :: {"status":200,"target":90}
CHECK A_quiz_200_projected: PASS :: {"status":200,"body":[{"id":"qA_ee690a64","courseId":"c_2020f15b-6d2b-42c0-858e-efeed787f4b9","chapterId":"ch1","nodeId":"nA1_ee690a64","qtype":"single_choice","stem":"A 私有题 MARKER_QUIZ_ee690a64","options":[{"key":"A","text":"甲"},{"key":"B","text":"乙"}],"evidence":[{"docId":"d_960c8962-4b89-4215-aec2-5112f4f8d793","page":1,"blocks":["L1"]}],"trustTier":"human_verified","usage":"diagnostic"}]}
CHECK A_signed_url_no_bearer_200: PASS :: {"status":200,"contentType":"application/pdf"}
CHECK A_sse_200: PASS :: {"status":200}
CHECK A_event_contains_private_payload: PASS :: {"event":"warning","id":"1"}
CHECK cross_GET graph: PASS :: {"status":404,"body":{"error":{"code":"NOT_FOUND","message":"资源不存在","retryable":false}}}
CHECK cross_GET doc-pages: PASS :: {"status":404,"body":{"error":{"code":"NOT_FOUND","message":"资源不存在","retryable":false}}}
CHECK cross_GET bitmap: PASS :: {"status":404,"body":{"error":{"code":"NOT_FOUND","message":"资源不存在","retryable":false}}}
CHECK cross_GET quiz: PASS :: {"status":404,"body":{"error":{"code":"NOT_FOUND","message":"资源不存在","retryable":false}}}
CHECK cross_GET state: PASS :: {"status":404,"body":{"error":{"code":"NOT_FOUND","message":"资源不存在","retryable":false}}}
CHECK cross_POST state: PASS :: {"status":404,"body":{"error":{"code":"NOT_FOUND","message":"资源不存在","retryable":false}}}
CHECK cross_POST events: PASS :: {"status":404,"body":{"error":{"code":"NOT_FOUND","message":"资源不存在","retryable":false}}}
CHECK cross_GET job events: PASS :: {"status":404,"body":{"error":{"code":"NOT_FOUND","message":"资源不存在","retryable":false}}}
CHECK cross_DELETE job: PASS :: {"status":404,"body":{"error":{"code":"NOT_FOUND","message":"资源不存在","retryable":false}}}
CHECK cross_POST ingest: PASS :: {"status":404,"body":{"error":{"code":"NOT_FOUND","message":"资源不存在","retryable":false}}}
CROSS_ACCOUNT_RESULTS [{"label":"GET graph","status":404,"code":"NOT_FOUND","leaked":false},{"label":"GET doc-pages","status":404,"code":"NOT_FOUND","leaked":false},{"label":"GET bitmap","status":404,"code":"NOT_FOUND","leaked":false},{"label":"GET quiz","status":404,"code":"NOT_FOUND","leaked":false},{"label":"GET state","status":404,"code":"NOT_FOUND","leaked":false},{"label":"POST state","status":404,"code":"NOT_FOUND","leaked":false},{"label":"POST events","status":404,"code":"NOT_FOUND","leaked":false},{"label":"GET job events","status":404,"code":"NOT_FOUND","leaked":false},{"label":"DELETE job","status":404,"code":"NOT_FOUND","leaked":false},{"label":"POST ingest","status":404,"code":"NOT_FOUND","leaked":false}]
CHECK B_own_course_state_200: PASS :: {"status":200}
APP_ROLE {"rolname":"examgraph_app","rolsuper":false,"rolbypassrls":false}
RLS_ENABLED_TABLES count=21 ["api.course_graphs","api.document_meta","api.monthly_usage","api.quiz_payloads","api.user_study_state","public.audio_assets","public.courses","public.diagram_judgments","public.diagrams","public.doc_pages","public.documents","public.edges","public.job_events","public.jobs","public.learning_events","public.lectures","public.nodes","public.plans","public.quiz_items","public.user_node_state","public.users"]
CHECK app_role_no_bypass_rls: PASS :: {"rolname":"examgraph_app","rolsuper":false,"rolbypassrls":false}
CHECK rls_enabled_21_tables: PASS :: 21
SET_LOCAL_ROLE_CURRENT_USER {"current_user":"examgraph_app"}
RLS_ROWS_AS_A {"courses":["c_2020f15b-6d2b-42c0-858e-efeed787f4b9"],"documents":["d_960c8962-4b89-4215-aec2-5112f4f8d793"],"doc_pages":["d_960c8962-4b89-4215-aec2-5112f4f8d793:1"],"nodes":["nA1_ee690a64","nA2_ee690a64"],"quiz_items":["qA_ee690a64"],"course_graphs":["c_2020f15b-6d2b-42c0-858e-efeed787f4b9"],"user_study_state":["c_2020f15b-6d2b-42c0-858e-efeed787f4b9"],"quiz_payloads":["qA_ee690a64"],"document_meta":["d_960c8962-4b89-4215-aec2-5112f4f8d793"],"jobs":["j_b15571bb-3a9b-4e8c-8aaf-7c53e164b5d8"],"job_events":["j_b15571bb-3a9b-4e8c-8aaf-7c53e164b5d8:1"],"user_node_state":["nA1_ee690a64"],"learning_events":["nA1_ee690a64"],"users":["qa_ac5_a_8fb62162d67840f38e8ca115c4917640"]}
RLS_ROWS_AS_B {"courses":["c_8aaa2ef7-5a63-47d9-9617-d7aa0c533c43"],"documents":[],"doc_pages":[],"nodes":["nB_ee690a64"],"quiz_items":[],"course_graphs":[],"user_study_state":[],"quiz_payloads":[],"document_meta":[],"jobs":[],"job_events":[],"user_node_state":[],"learning_events":[],"users":["qa_ac5_b_dd43e43d3b1343d1b5b8a7ad0a49cc93"]}
RLS_ROWS_NO_USER {"courses":[],"documents":[],"doc_pages":[],"nodes":[],"quiz_items":[],"course_graphs":[],"user_study_state":[],"quiz_payloads":[],"document_meta":[],"jobs":[],"job_events":[],"user_node_state":[],"learning_events":[],"users":[]}
CHECK rls_A_sees_own_only: PASS :: {"courses":["c_2020f15b-6d2b-42c0-858e-efeed787f4b9"],"documents":["d_960c8962-4b89-4215-aec2-5112f4f8d793"],"doc_pages":["d_960c8962-4b89-4215-aec2-5112f4f8d793:1"],"nodes":["nA1_ee690a64","nA2_ee690a64"],"quiz_items":["qA_ee690a64"],"course_graphs":["c_2020f15b-6d2b-42c0-858e-efeed787f4b9"],"user_study_state":["c_2020f15b-6d2b-42c0-858e-efeed787f4b9"],"quiz_payloads":["qA_ee690a64"],"document_meta":["d_960c8962-4b89-4215-aec2-5112f4f8d793"],"jobs":["j_b15571bb-3a9b-4e8c-8aaf-7c53e164b5d8"],"job_events":["j_b15571bb-3a9b-4e8c-8aaf-7c53e164b5d8:1"],"user_node_state":["nA1_ee690a64"],"learning_events":["nA1_ee690a64"],"users":["qa_ac5_a_8fb62162d67840f38e8ca115c4917640"]}
CHECK rls_B_sees_own_only: PASS :: {"courses":["c_8aaa2ef7-5a63-47d9-9617-d7aa0c533c43"],"documents":[],"doc_pages":[],"nodes":["nB_ee690a64"],"quiz_items":[],"course_graphs":[],"user_study_state":[],"quiz_payloads":[],"document_meta":[],"jobs":[],"job_events":[],"user_node_state":[],"learning_events":[],"users":["qa_ac5_b_dd43e43d3b1343d1b5b8a7ad0a49cc93"]}
CHECK rls_no_user_sees_nothing: PASS :: {"courses":[],"documents":[],"doc_pages":[],"nodes":[],"quiz_items":[],"course_graphs":[],"user_study_state":[],"quiz_payloads":[],"document_meta":[],"jobs":[],"job_events":[],"user_node_state":[],"learning_events":[],"users":[]}
CHECK rate_course_create_5_then_429: PASS :: {"preceding":[201,201,201,201,201],"sixthStatus":429,"sixthBody":{"error":{"code":"RATE_LIMITED","message":"请求过于频繁，请稍后重试","retryable":true,"details":{"bucket":"courseCreate","limit":5,"retryAfterSeconds":86400}}},"retryAfter":"86400"}
CHECK rate_course_ingest_3_then_429: PASS :: {"preceding":[202,202,202],"fourthStatus":429,"fourthBody":{"error":{"code":"RATE_LIMITED","message":"请求过于频繁，请稍后重试","retryable":true,"details":{"bucket":"courseIngest","limit":3,"retryAfterSeconds":3600}}},"jobCount":3}
CHECK rate_general_60_then_429: PASS :: {"preceding200":60,"request61Status":429,"request61Body":{"error":{"code":"RATE_LIMITED","message":"请求过于频繁，请稍后重试","retryable":true,"details":{"bucket":"general","limit":60,"retryAfterSeconds":60}}}}
QUOTA_WINDOW {"month":"2026-12","resetsAt":"2027-01-01T00:00:00.000Z"}
CHECK quota_token_exceeded_422: PASS :: {"status":422,"body":{"error":{"code":"TOKEN_BUDGET_EXCEEDED","message":"本月 Token 额度已耗尽，将于 2027-01-01T00:00:00.000Z 恢复","retryable":true,"details":{"kind":"tokens","used":1000,"limit":1000,"resetsAt":"2027-01-01T00:00:00.000Z"}}},"expectedResetsAt":"2027-01-01T00:00:00.000Z"}
CHECK quota_tts_exceeded_422: PASS :: {"status":422,"body":{"error":{"code":"TTS_BUDGET_EXCEEDED","message":"本月语音字符额度已耗尽，将于 2027-01-01T00:00:00.000Z 恢复","retryable":true,"details":{"kind":"chars","used":500,"limit":500,"resetsAt":"2027-01-01T00:00:00.000Z"}}},"expectedResetsAt":"2027-01-01T00:00:00.000Z"}
CHECK quota_below_limit_202: PASS :: {"status":202,"body":{"jobId":"j_83c5bf93-f34c-408d-8e6a-89084f80ac81"}}
CHECK grade_marker_answer_200: PASS :: {"status":200,"body":{"correct":false,"explanation":"A 解析 MARKER_QUIZ_ee690a64"}}
CHECK invalid_marker_payload_400: PASS :: {"status":400}
LOG_CHECK {"logFile":"H:\\ExamGraph\\.tmp\\qa-api01\\ac5-server.log","logBytes":43519,"lineCount":217,"incomingRequestCount":106,"markerHits":{"course":0,"ingest":0,"file":0,"quiz":0,"answer":0,"state":0,"event":0,"invalid":0},"bearerLeak":false}
CHECK logs_captured_requests: PASS :: {"incomingCount":106,"lineCount":217}
CHECK logs_contain_no_inserted_markers: PASS :: {"course":0,"ingest":0,"file":0,"quiz":0,"answer":0,"state":0,"event":0,"invalid":0}
CHECK logs_contain_no_bearer_token: PASS :: {"bearerLeak":false,"userLeak":false}
RESULT PASS
```

**判定**：PASS（授权请求成功、越权数据不可见、应用角色 RLS 行隔离生效、5/天与 3/小时与 60/分 429、月额度 422 含恢复时间、日志无插入正文标记）

### AC6

**执行命令**

```bash
cd H:/ExamGraph && node .tmp/qa-api01/ac6.mjs > .tmp/qa-api01/ac6.out 2>&1; code=$?; echo "EXIT=$code"; cat .tmp/qa-api01/ac6.out
```

**真实输出**

```text
EXIT=0
SEEDED_FULL_PAYLOADS [{"id":"q2_94f98583","payload":{"id":"q2_94f98583","stem":"默认容差数值题","qtype":"numeric_fill","usage":"diagnostic","nodeId":"n1_94f98583","courseId":"c_f461afde-3a4b-47c2-af43-e6722683c493","evidence":[{"page":1,"docId":"doc-graph","blocks":["b1"]}],"answerKey":"200","chapterId":"ch1","trustTier":"human_verified","explanation":"默认容差解析：max(0.01, |200|×0.01)=2"}},{"id":"q3_94f98583","payload":{"id":"q3_94f98583","stem":"显式容差数值题","qtype":"numeric_fill","usage":"diagnostic","nodeId":"n2_94f98583","courseId":"c_f461afde-3a4b-47c2-af43-e6722683c493","evidence":[{"page":1,"docId":"doc-graph","blocks":["b1"]}],"answerKey":"200","chapterId":"ch2","trustTier":"human_verified","explanation":"显式容差解析","numericTolerance":0.5}}]
QUIZ_CH1_RESPONSE {"status":200,"body":[{"id":"q1_94f98583","courseId":"c_f461afde-3a4b-47c2-af43-e6722683c493","chapterId":"ch1","nodeId":"n1_94f98583","qtype":"single_choice","stem":"单选题干","options":[{"key":"A","text":"选项 A"},{"key":"B","text":"选项 B"},{"key":"C","text":"选项 C"},{"key":"D","text":"选项 D"}],"evidence":[{"docId":"doc-graph","page":1,"blocks":["b1"]}],"trustTier":"human_verified","usage":"diagnostic"},{"id":"q2_94f98583","courseId":"c_f461afde-3a4b-47c2-af43-e6722683c493","chapterId":"ch1","nodeId":"n1_94f98583","qtype":"numeric_fill","stem":"默认容差数值题","evidence":[{"docId":"doc-graph","page":1,"blocks":["b1"]}],"trustTier":"human_verified","usage":"diagnostic"}]}
CHECK quiz_ch1_filtered_ids: PASS :: ["q1_94f98583","q2_94f98583"]
CHECK quiz_ch1_projection_omits_answer_explanation_tolerance: PASS :: {"forbiddenKeys":["answerKey","explanation","numericTolerance"],"hasAnswerKey":false,"hasExplanation":false,"hasNumericTolerance":false,"hasAnswerValue200":false}
CHECK quiz_projection_keeps_usage_chapter_node: PASS :: {"id":"q1_94f98583","courseId":"c_f461afde-3a4b-47c2-af43-e6722683c493","chapterId":"ch1","nodeId":"n1_94f98583","qtype":"single_choice","stem":"单选题干","options":[{"key":"A","text":"选项 A"},{"key":"B","text":"选项 B"},{"key":"C","text":"选项 C"},{"key":"D","text":"选项 D"}],"evidence":[{"docId":"doc-graph","page":1,"blocks":["b1"]}],"trustTier":"human_verified","usage":"diagnostic"}
QUIZ_CH2_RESPONSE {"status":200,"body":[{"id":"q3_94f98583","courseId":"c_f461afde-3a4b-47c2-af43-e6722683c493","chapterId":"ch2","nodeId":"n2_94f98583","qtype":"numeric_fill","stem":"显式容差数值题","evidence":[{"docId":"doc-graph","page":1,"blocks":["b1"]}],"trustTier":"human_verified","usage":"diagnostic"}]}
CHECK quiz_ch2_explicit_tolerance_projected: PASS :: "[{\"id\":\"q3_94f98583\",\"courseId\":\"c_f461afde-3a4b-47c2-af43-e6722683c493\",\"chapterId\":\"ch2\",\"nodeId\":\"n2_94f98583\",\"qtype\":\"numeric_fill\",\"stem\":\"显式容差数值题\",\"evidence\":[{\"docId\":\"doc-graph\",\"page\":1,\"blocks\":[\"b1\"]}],\"trustTier\":\"human_verified\",\"usage\":\"diagnostic\"}]"
CHECK quiz_filter_by_nodeId: PASS :: [{"id":"q3_94f98583","courseId":"c_f461afde-3a4b-47c2-af43-e6722683c493","chapterId":"ch2","nodeId":"n2_94f98583","qtype":"numeric_fill","stem":"显式容差数值题","evidence":[{"docId":"doc-graph","page":1,"blocks":["b1"]}],"trustTier":"human_verified","usage":"diagnostic"}]
CHECK quiz_filter_by_usage_selfcheck: PASS :: [{"id":"q4_94f98583","courseId":"c_f461afde-3a4b-47c2-af43-e6722683c493","chapterId":"ch1","nodeId":"n1_94f98583","qtype":"true_false","stem":"自检判断题","evidence":[{"docId":"doc-graph","page":1,"blocks":["b1"]}],"trustTier":"human_verified","usage":"selfcheck"}]
CHECK quiz_course_isolation_excludes_other_course_and_B: PASS :: ["q1_94f98583","q2_94f98583","q3_94f98583","q4_94f98583"]
CHECK quiz_bad_usage_400: PASS :: {"status":400,"body":{"error":{"code":"INVALID_PAYLOAD","message":"请求参数不符合契约","retryable":false,"details":{"issues":[{"path":"usage","code":"invalid_value"}]}}}}
CHECK quiz_cross_account_404: PASS :: {"status":404,"body":{"error":{"code":"NOT_FOUND","message":"资源不存在","retryable":false}}}
CHECK quiz_B_sees_own: PASS :: ["q6_94f98583"]
CHECK quiz_missing_returns_empty_array_for_manual_init: PASS :: {"status":200,"body":[]}
GRADE_CHOICE {"true":{"correct":true,"explanation":"因为选 B"},"false":{"correct":false,"explanation":"因为选 B"}}
CHECK grade_single_choice: PASS :: {"true":{"correct":true,"explanation":"因为选 B"},"false":{"correct":false,"explanation":"因为选 B"}}
CHECK grade_numeric_default_tolerance_202_true: PASS :: {"correct":true,"explanation":"默认容差解析：max(0.01, |200|×0.01)=2"}
CHECK grade_numeric_default_tolerance_198_true: PASS :: {"correct":true,"explanation":"默认容差解析：max(0.01, |200|×0.01)=2"}
CHECK grade_numeric_default_tolerance_202.0001_false: PASS :: {"correct":false,"explanation":"默认容差解析：max(0.01, |200|×0.01)=2"}
CHECK grade_numeric_default_tolerance_197.9999_false: PASS :: {"correct":false,"explanation":"默认容差解析：max(0.01, |200|×0.01)=2"}
CHECK grade_numeric_default_tolerance_not-a-number_false: PASS :: {"correct":false,"explanation":"默认容差解析：max(0.01, |200|×0.01)=2"}
GRADE_NUMERIC_DEFAULT_TOL2 [{"answer":"202","expected":true,"status":200,"body":{"correct":true,"explanation":"默认容差解析：max(0.01, |200|×0.01)=2"}},{"answer":"198","expected":true,"status":200,"body":{"correct":true,"explanation":"默认容差解析：max(0.01, |200|×0.01)=2"}},{"answer":"202.0001","expected":false,"status":200,"body":{"correct":false,"explanation":"默认容差解析：max(0.01, |200|×0.01)=2"}},{"answer":"197.9999","expected":false,"status":200,"body":{"correct":false,"explanation":"默认容差解析：max(0.01, |200|×0.01)=2"}},{"answer":"not-a-number","expected":false,"status":200,"body":{"correct":false,"explanation":"默认容差解析：max(0.01, |200|×0.01)=2"}}]
CHECK grade_numeric_explicit_tolerance_200.5_true: PASS :: {"correct":true,"explanation":"显式容差解析"}
CHECK grade_numeric_explicit_tolerance_199.5_true: PASS :: {"correct":true,"explanation":"显式容差解析"}
CHECK grade_numeric_explicit_tolerance_200.5001_false: PASS :: {"correct":false,"explanation":"显式容差解析"}
CHECK grade_numeric_explicit_tolerance_199.4999_false: PASS :: {"correct":false,"explanation":"显式容差解析"}
GRADE_NUMERIC_EXPLICIT_TOL0_5 [{"answer":"200.5","expected":true,"status":200,"body":{"correct":true,"explanation":"显式容差解析"}},{"answer":"199.5","expected":true,"status":200,"body":{"correct":true,"explanation":"显式容差解析"}},{"answer":"200.5001","expected":false,"status":200,"body":{"correct":false,"explanation":"显式容差解析"}},{"answer":"199.4999","expected":false,"status":200,"body":{"correct":false,"explanation":"显式容差解析"}}]
CHECK grade_cross_account_404: PASS :: {"status":404,"body":{"error":{"code":"NOT_FOUND","message":"资源不存在","retryable":false}}}
CHECK grade_missing_answer_400: PASS :: {"status":400,"body":{"error":{"code":"INVALID_PAYLOAD","message":"请求参数不符合契约","retryable":false,"details":{"issues":[{"path":"answer","code":"invalid_type"}]}}}}
STATE_INITIAL {"schemaVersion":2,"courseId":"c_f461afde-3a4b-47c2-af43-e6722683c493","target":80,"dailyBudget":[],"nodeStates":{},"done":[],"edits":{"edges":{},"addedEdges":[],"nodes":{},"forcedInclude":[],"diagramOverride":{}},"params":{},"progress":{}}
CHECK state_initial_default: PASS :: {"schemaVersion":2,"courseId":"c_f461afde-3a4b-47c2-af43-e6722683c493","target":80,"dailyBudget":[],"nodeStates":{},"done":[],"edits":{"edges":{},"addedEdges":[],"nodes":{},"forcedInclude":[],"diagramOverride":{}},"params":{},"progress":{}}
STATE_PATCH1 {"schemaVersion":2,"courseId":"c_f461afde-3a4b-47c2-af43-e6722683c493","target":90,"dailyBudget":[{"date":"2026-12-16","minutes":120}],"nodeStates":{"n1_94f98583":{"p":0.4,"source":"quiz","updatedAt":"2026-12-15T10:00:00.000Z"}},"done":["n1_94f98583"],"edits":{"edges":{},"addedEdges":[],"nodes":{"n1_94f98583":{"minutes":15}},"forcedInclude":["n2_94f98583"],"diagramOverride":{}},"params":{},"progress":{"n1_94f98583":{"mode":"read","sectionId":"s1","scrollY":12}}}
CHECK state_patch1_merged: PASS :: {"schemaVersion":2,"courseId":"c_f461afde-3a4b-47c2-af43-e6722683c493","target":90,"dailyBudget":[{"date":"2026-12-16","minutes":120}],"nodeStates":{"n1_94f98583":{"p":0.4,"source":"quiz","updatedAt":"2026-12-15T10:00:00.000Z"}},"done":["n1_94f98583"],"edits":{"edges":{},"addedEdges":[],"nodes":{"n1_94f98583":{"minutes":15}},"forcedInclude":["n2_94f98583"],"diagramOverride":{}},"params":{},"progress":{"n1_94f98583":{"mode":"read","sectionId":"s1","scrollY":12}}}
STATE_PATCH2 {"schemaVersion":2,"courseId":"c_f461afde-3a4b-47c2-af43-e6722683c493","target":90,"dailyBudget":[{"date":"2026-12-16","minutes":120},{"date":"2026-12-17","minutes":60}],"nodeStates":{"n1_94f98583":{"p":0.4,"source":"quiz","updatedAt":"2026-12-15T10:00:00.000Z"},"n2_94f98583":{"p":0.7,"source":"manual","updatedAt":"2026-12-15T11:00:00.000Z"}},"done":["n1_94f98583","n2_94f98583"],"edits":{"edges":{"e1":{"action":"confirm"}},"addedEdges":[],"nodes":{"n1_94f98583":{"minutes":15}},"forcedInclude":["n2_94f98583"],"diagramOverride":{}},"params":{"confusionThreshold":0.5},"progress":{"n1_94f98583":{"mode":"read","sectionId":"s1","scrollY":12}}}
CHECK state_patch2_incremental_merge: PASS :: {"schemaVersion":2,"courseId":"c_f461afde-3a4b-47c2-af43-e6722683c493","target":90,"dailyBudget":[{"date":"2026-12-16","minutes":120},{"date":"2026-12-17","minutes":60}],"nodeStates":{"n1_94f98583":{"p":0.4,"source":"quiz","updatedAt":"2026-12-15T10:00:00.000Z"},"n2_94f98583":{"p":0.7,"source":"manual","updatedAt":"2026-12-15T11:00:00.000Z"}},"done":["n1_94f98583","n2_94f98583"],"edits":{"edges":{"e1":{"action":"confirm"}},"addedEdges":[],"nodes":{"n1_94f98583":{"minutes":15}},"forcedInclude":["n2_94f98583"],"diagramOverride":{}},"params":{"confusionThreshold":0.5},"progress":{"n1_94f98583":{"mode":"read","sectionId":"s1","scrollY":12}}}
CHECK state_courseId_mismatch_400: PASS :: {"status":400,"body":{"error":{"code":"INVALID_PAYLOAD","message":"courseId 与路径不一致","retryable":false}}}
STATE_DB_NODE_STATES [{"node_id":"n1_94f98583","p":0.4,"source":"quiz"},{"node_id":"n2_94f98583","p":0.7,"source":"manual"}]
CHECK state_persisted_in_db: PASS :: {"done":["n1_94f98583","n2_94f98583"],"edits":{"edges":{"e1":{"action":"confirm"}},"nodes":{"n1_94f98583":{"minutes":15}},"addedEdges":[],"forcedInclude":["n2_94f98583"],"diagramOverride":{}},"params":{"confusionThreshold":0.5},"target":90,"courseId":"c_f461afde-3a4b-47c2-af43-e6722683c493","progress":{"n1_94f98583":{"mode":"read","scrollY":12,"sectionId":"s1"}},"nodeStates":{"n1_94f98583":{"p":0.4,"source":"quiz","updatedAt":"2026-12-15T10:00:00.000Z"},"n2_94f98583":{"p":0.7,"source":"manual","updatedAt":"2026-12-15T11:00:00.000Z"}},"dailyBudget":[{"date":"2026-12-16","minutes":120},{"date":"2026-12-17","minutes":60}],"schemaVersion":2}
CHECK state_synced_user_node_state: PASS :: [{"node_id":"n1_94f98583","p":0.4,"source":"quiz"},{"node_id":"n2_94f98583","p":0.7,"source":"manual"}]
NEW_INSTANCE_STATE_READBACK {"status":200,"body":{"schemaVersion":2,"courseId":"c_f461afde-3a4b-47c2-af43-e6722683c493","target":90,"dailyBudget":[{"date":"2026-12-16","minutes":120},{"date":"2026-12-17","minutes":60}],"nodeStates":{"n1_94f98583":{"p":0.4,"source":"quiz","updatedAt":"2026-12-15T10:00:00.000Z"},"n2_94f98583":{"p":0.7,"source":"manual","updatedAt":"2026-12-15T11:00:00.000Z"}},"done":["n1_94f98583","n2_94f98583"],"edits":{"edges":{"e1":{"action":"confirm"}},"addedEdges":[],"nodes":{"n1_94f98583":{"minutes":15}},"forcedInclude":["n2_94f98583"],"diagramOverride":{}},"params":{"confusionThreshold":0.5},"progress":{"n1_94f98583":{"mode":"read","sectionId":"s1","scrollY":12}}}}
CHECK new_instance_state_readback_matches: PASS :: {"status":200,"equal":true}
NEW_INSTANCE_GRADE {"quizStatus":200,"projected":true,"default202":{"correct":true,"explanation":"默认容差解析：max(0.01, |200|×0.01)=2"},"default202_0001":{"correct":false,"explanation":"默认容差解析：max(0.01, |200|×0.01)=2"},"explicit200_5":{"correct":true,"explanation":"显式容差解析"}}
CHECK new_instance_quiz_grade_works: PASS :: {"quizStatus":200,"default202":{"correct":true,"explanation":"默认容差解析：max(0.01, |200|×0.01)=2"},"default202_0001":{"correct":false,"explanation":"默认容差解析：max(0.01, |200|×0.01)=2"},"explicit200_5":{"correct":true,"explanation":"显式容差解析"}}
RESULT PASS
```

**判定**：PASS（答前投影无敏感字段，默认/显式容差判分正确，状态保存/恢复与新实例衔接一致）

### 任务级核对（feature_list.json tasks / artifacts）

| task | 核对结果 | 独立证据 |
|------|----------|----------|
| `POST /courses`、`POST /courses/:id/documents`（multipart、D2-2 `scanned`/`isScanned`、D2-5 图片上传与 `doc_kind` 枚举迁移）、`POST /courses/:id/ingest` | PASS | §六 任务级输出 `tasks.mjs`：scanned true/alias/false 与非法值 400、image 上传 `kind=image`、枚举 `["pdf","pptx","image"]`、ingest 创建 `queued` job 且 `checkpoint.inputs` 完整；AC3/AC4 另行覆盖错误与大小边界 |
| `GET /jobs/:jobId/events`：事件先过 Zod、核课程归属、按 `(job_id, seq)` 提交推送、`Last-Event-ID` 只续传、15 s 心跳不占序号、partial JSON 不直发、IndexedDB 不替代 `job_events` | PASS | AC1 实测 SSE 只读 `job_events` 且畸形/未知事件跳过；AC2 实测 15 s 心跳与业务 seq 独立；`append-check.ts` 实测 `appendJobEvent` 先 Zod 后插入、非法类型/载荷抛 `INVALID_JOB_EVENT` 且不落库，序号 1→2→3；SSE 重放查询仅读 `public.job_events`，无阶段内部 partial 发布或 IndexedDB 路径 |
| `DELETE /jobs/:jobId` | PASS | `tasks.mjs`：未完成 job 取消 204 且 DB `status=cancelled`，重复取消 204，跨账号 404；已完成 job 保持 `done` 并返回 204 |
| 统一错误体与错误码表 | PASS | AC3/AC4/AC5 与 `tasks.mjs` 实测 400/401/404/413/415/422/429 均为 `{error:{code,message,retryable,details?}}`；`LLM_UPSTREAM_ERROR` 属后续上游调用路径，API-01 无 LLM 调用入口，本轮无该码触发点 |
| 按用户限流与配额 | PASS | AC5：创建 5/天、ingest 3/小时、一般 60/分均在第 N+1 次 429，`Retry-After` 与 `details.retryAfterSeconds` 一致；`MONTHLY_TOKEN_QUOTA=1000`/`MONTHLY_TTS_CHAR_QUOTA=500` 注入下 422 含 `used/limit/resetsAt` 与恢复时间，未超限 202 |
| §7.1 `GET /graph`、`GET /doc-pages`、`GET /pages/:docId/:page.png`（image/webp）、`POST /events`；私有 PDF 5 分钟签名 URL（凭据不出服务端）；业务路由均在 `/api/v1` | PASS | `tasks.mjs`：图谱全量 200、`?chapter=ch1` 过滤节点/边/信号、未知章 404；布局 200、位图 200 `image/webp`、缺页 404；事件批量 204 且伪造 userId/未知 nodeId 400；PDF 上传返回 `/api/v1/files/...`，解码 `exp` TTL=300 s，无 Bearer 可取，篡改/非法 token 401；路由清单均位于 `/api/v1`（`/health` 除外） |
| `POST /courses/:id/state` 前置；`GET /quiz` 答前投影（省略 answerKey/explanation/numericTolerance）沿用 usage/chapter 可按 nodeId；`POST /grade` 服务端完整题调用 ENGINE-09 | PASS | AC6：投影字段逐项核验、usage/chapter/nodeId 筛选、默认容差 2 与显式容差 0.5 边界判分、`{correct,explanation}`；缺题课程返回 `[]`、他课私题不混入、跨账号 404 |
| 课程/job/资产仅所属账号可见、§8.2 RLS、pino 与错误报告脱敏 | PASS | AC5：10 类越权请求 404 且无标记；`examgraph_app` NOBYPASSRLS，21 张表 `relrowsecurity=true`，A/B/空用户行隔离；106 条请求日志中 8 类标记命中 0、Bearer/user id 不出现 |
| 按 D4/D5 承接登录来源、课程列表、状态读回；诊断题按课程/章节/节点关联，普通课程已有题可用，缺题手动初始化，隔离他课私题 | PASS | `tasks.mjs`：无 Bearer/Bad Basic 401，课程列表仅当前账号；AC6：状态写/读回与第二实例恢复；诊断题按 usage/chapter/nodeId 返回、缺题 `[]`、他课题不出现 |

**任务级执行命令**

```bash
cd H:/ExamGraph && node .tmp/qa-api01/tasks.mjs > .tmp/qa-api01/tasks.out 2>&1; code=$?; echo "EXIT=$code"; cat .tmp/qa-api01/tasks.out
cd H:/ExamGraph && node node_modules/tsx/dist/cli.mjs .tmp/qa-api01/append-check.ts > .tmp/qa-api01/append-check.out 2>&1; code=$?; echo "EXIT=$code"; cat .tmp/qa-api01/append-check.out
```

**任务级真实输出（tasks.mjs）**

```text
EXIT=0
CHECK health_public: PASS :: {"status":200,"body":{"status":"ok","version":"0.1.0"}}
CHECK missing_auth_401_unified: PASS :: {"status":401,"body":{"error":{"code":"UNAUTHORIZED","message":"未登录或凭据无效","retryable":false}}}
CHECK bad_auth_401_unified: PASS :: {"status":401,"body":{"error":{"code":"UNAUTHORIZED","message":"未登录或凭据无效","retryable":false}}}
CHECK unknown_route_404_unified: PASS :: {"status":404,"body":{"error":{"code":"NOT_FOUND","message":"资源不存在","retryable":false}}}
CHECK create_course_A_201: PASS :: {"status":201,"body":{"courseId":"c_5d383d63-8244-4c98-8a74-44489b163e13"}}
CHECK course_list_isolated_and_shape: PASS :: {"listA":{"courses":[{"id":"c_5d383d63-8244-4c98-8a74-44489b163e13","name":"任务核对 A 课程","status":"parsing","createdAt":"2026-12-15T08:44:21.124Z"}]},"listB":{"courses":[{"id":"c_a956251c-34e7-4305-9f63-f90aab8b89a6","name":"任务核对 B 课程","status":"parsing","createdAt":"2026-12-15T08:44:21.138Z"}]}}
SCANNED_META [{"doc_id":"d_99247d33-bd98-405b-bb91-9b4e97a97088","scanned":true},{"doc_id":"d_caf304ab-6311-429d-960d-b9d0422da86a","scanned":true},{"doc_id":"d_59dee797-21eb-4881-84d5-49763a0fcfef","scanned":false}]
CHECK scanned_true_persisted: PASS :: {"status":202,"scanned":true}
CHECK isScanned_alias_persisted: PASS :: {"status":202,"scanned":true}
CHECK scanned_false_persisted: PASS :: {"status":202,"scanned":false}
CHECK scanned_invalid_bool_400: PASS :: {"status":400,"body":{"error":{"code":"INVALID_PAYLOAD","message":"scanned 必须是布尔值","retryable":false}}}
DOC_KIND_ENUM ["pdf","pptx","image"]
IMAGE_DOC_ROW {"id":"d_ffdba899-97b1-4bba-af8e-68eb3d86524e","kind":"image","pages":1,"parse_status":"uploaded"}
CHECK image_upload_202_db_row: PASS :: {"status":202,"body":{"docId":"d_ffdba899-97b1-4bba-af8e-68eb3d86524e"},"row":{"id":"d_ffdba899-97b1-4bba-af8e-68eb3d86524e","kind":"image","pages":1,"parse_status":"uploaded"}}
CHECK doc_kind_enum_has_image: PASS :: ["pdf","pptx","image"]
CHECK bad_image_415: PASS :: {"status":415,"body":{"error":{"code":"UNSUPPORTED_FORMAT","message":"不支持的图片格式（支持 PNG/JPEG/WebP/GIF）","retryable":false}}}
CHECK pdf_upload_202_with_uploadUrl: PASS :: {"status":202,"body":{"docId":"d_4742e6bd-f123-4d04-b791-a5e7d71f0c4a","uploadUrl":"/api/v1/files/eyJjb3Vyc2VJZCI6ImNfNWQzODNkNjMtODI0NC00Yzk4LThhNzQtNDQ0ODliMTYzZTEzIiwiZG9jSWQiOiJkXzQ3NDJlNmJkLWYxMjMtNGQwNC1iNzkxLWE1ZTdkNzFmMGM0YSIsImV4cCI6MTc5NzMyNDU2MX0.Pd4_NGkhKuC7I5D6N5Nru0oaRI7nKmhUOGLluk_KqxM"}}
SIGNED_URL_DECODED {"courseId":"c_5d383d63-8244-4c98-8a74-44489b163e13","docId":"d_4742e6bd-f123-4d04-b791-a5e7d71f0c4a","exp":1797324561,"courseIdMatches":true,"ttlSeconds":300}
CHECK signed_url_ttl_5min: PASS :: {"decoded":{"courseId":"c_5d383d63-8244-4c98-8a74-44489b163e13","docId":"d_4742e6bd-f123-4d04-b791-a5e7d71f0c4a","exp":1797324561},"ttlSeconds":300}
CHECK signed_url_no_bearer_200: PASS :: {"status":200,"contentType":"application/pdf"}
CHECK signed_url_tampered_401: PASS :: {"status":401,"body":{"error":{"code":"UNAUTHORIZED","message":"签名 URL 无效或已过期","retryable":false}}}
CHECK signed_url_invalid_401: PASS :: {"status":401,"body":{"error":{"code":"UNAUTHORIZED","message":"签名 URL 无效或已过期","retryable":false}}}
CHECK graph_full_200: PASS :: {"status":200,"chapters":["ch1","ch2"],"nodes":["task_n1_e5714839","task_n2_e5714839"]}
CHECK graph_chapter_filter: PASS :: {"status":200,"chapters":["ch1"],"nodes":["task_n1_e5714839"],"edges":[],"exams":[{"id":"ex1","examId":"exam-1","questionNo":"1","qtype":"short_answer","totalScore":10,"text":"真题","allocations":[{"nodeId":"task_n1_e5714839","share":0.6,"confidence":0.9}]}],"scope":[{"id":"sc1","rawText":"范围","matches":[{"nodeId":"task_n1_e5714839","emphasis":"key","confidence":0.9}]}],"homework":[{"id":"hw1","text":"作业","nodeIds":["task_n1_e5714839"]}]}
CHECK graph_unknown_chapter_404: PASS :: {"status":404,"body":{"error":{"code":"NOT_FOUND","message":"资源不存在","retryable":false}}}
CHECK doc_pages_200: PASS :: {"status":200,"body":{"docId":"d_4742e6bd-f123-4d04-b791-a5e7d71f0c4a","page":1,"kind":"pdf","width":300,"height":200,"hasTextLayer":true,"blocks":[{"id":"L1","text":"layout block","kind":"text","order":0}]}}
CHECK pages_bitmap_200_image_webp: PASS :: {"status":200,"contentType":"image/webp","bodyText":"RIFFxxxxWEBPtask-bitmap"}
CHECK pages_bitmap_missing_404: PASS :: {"status":404,"body":{"error":{"code":"NOT_FOUND","message":"资源不存在","retryable":false}}}
CHECK events_batch_204_persisted: PASS :: {"status":204,"persisted":1}
CHECK events_spoofed_user_400: PASS :: {"status":400,"body":{"error":{"code":"INVALID_PAYLOAD","message":"事件 userId/courseId 与登录身份或课程不一致","retryable":false}}}
CHECK events_unknown_node_400: PASS :: {"status":400,"body":{"error":{"code":"INVALID_PAYLOAD","message":"事件 nodeId 不属于该课程","retryable":false}}}
CHECK ingest_creates_queued_graph_job_with_inputs: PASS :: {"status":202,"job":{"id":"j_91d4878d-7743-4d5a-8fac-170663be75b0","kind":"graph","status":"queued","checkpoint":{"inputs":{"examsText":"真题文本","scopeText":"范围文本","homeworkText":"作业文本"}}}}
CHECK delete_job_cancel_204_idempotent_and_cross_404: PASS :: {"first":204,"statusAfterFirst":"cancelled","second":204,"cross":{"status":404,"body":{"error":{"code":"NOT_FOUND","message":"资源不存在","retryable":false}}}}
CHECK delete_done_job_keeps_done_204: PASS :: {"deleteStatus":204,"statusAfter":"done"}
PUBLIC_BASE_TABLES count=16 ["audio_assets","courses","diagram_judgments","diagrams","doc_pages","documents","edges","job_events","jobs","learning_events","lectures","nodes","plans","quiz_items","user_node_state","users"]
API_TABLES ["course_graphs","document_meta","monthly_usage","quiz_payloads","user_study_state"]
CHECK public_16_tables_contract: PASS :: ["audio_assets","courses","diagram_judgments","diagrams","doc_pages","documents","edges","job_events","jobs","learning_events","lectures","nodes","plans","quiz_items","user_node_state","users"]
CHECK api_5_tables_contract: PASS :: ["course_graphs","document_meta","monthly_usage","quiz_payloads","user_study_state"]
RESULT PASS
```

**任务级真实输出（append-check.ts）**

```text
EXIT=0
APPEND_RESULT {"s1":1,"s2":2,"s3":3,"invalidTypeError":"INVALID_JOB_EVENT: bogus_type","invalidPayloadError":"INVALID_JOB_EVENT: stage","rows":[{"seq":1,"type":"stage","payload":{"stage":"S1","status":"running","progress":0.1}},{"seq":2,"type":"warning","payload":{"code":"W1","message":"合法告警"}},{"seq":3,"type":"stage","payload":{"stage":"S2","status":"running","progress":0.2}}]}
CHECK valid_events_get_monotonic_seq: PASS :: {"s1":1,"s2":2,"s3":3}
CHECK invalid_events_rejected_before_persist: PASS :: {"invalidTypeError":"INVALID_JOB_EVENT: bogus_type","invalidPayloadError":"INVALID_JOB_EVENT: stage"}
CHECK job_events_rows_match_valid_only: PASS :: [{"seq":1,"type":"stage","payload":{"stage":"S1","status":"running","progress":0.1}},{"seq":2,"type":"warning","payload":{"code":"W1","message":"合法告警"}},{"seq":3,"type":"stage","payload":{"stage":"S2","status":"running","progress":0.2}}]
RESULT PASS
```

**artifacts 核对输出**

```text
-rw-r--r-- 1 lx8nb 197609 25703 Dec 15 16:30 apps/api/src/routes/courses.ts
-rw-r--r-- 1 lx8nb 197609  6333 Dec 15 16:31 apps/api/src/routes/jobs.ts
-rw-r--r-- 1 lx8nb 197609  6467 Dec 15 16:31 apps/api/src/sse.ts
-rw-r--r-- 1 lx8nb 197609 10211 Dec 15 16:19 packages/db/drizzle/0001_api01.sql
```

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| 共同基线执行 `EXAMGRAPH_PG_TEST=1 pnpm verify` | PASS | 退出码 0；lint、9 个 workspace typecheck、全量 test（含 `apps/api` 16 文件 88 测试，API-01 集成 11 项在 PG 门控下实跑）、ADR-3 边界 88 文件 0 违规、strict 正向与 4 个负向探针全部通过；完整输出见下 |
| `pnpm schema:check` | PASS | 退出码 0，32 个 schema 全部一致；本次未修改 `packages/schema` 字段或导出（`git diff -- packages/schema` 为空），完整输出见下 |
| 公开契约（schema 字段 / API 路径 / 包导出 / 迁移与 DB-01 16 表契约） | PASS | `packages/schema` 无改动；`package.json`/`pnpm-lock.yaml` 无改动（无新增依赖）；API 路由均 `/api/v1`（`/health` 公开）；`0001_api01.sql` 仅增 `doc_kind` 枚举值 `image` 与 `api` schema 5 表，公开表保持 16 张；`pnpm db:migrate` 幂等输出「已应用迁移数：2」；实物见下 |
| 无密钥入库 | PASS | `.env.local` 未被 git 跟踪；对 `.env.example`、`apps/api/src`、`packages/db` 迁移与 schema 的密钥模式扫描无命中（`NO_SECRET_PATTERN_MATCHES`），输出见下 |
| ADR-3 包边界 | PASS | `pnpm check:boundaries`：schema 13 / engine 32 / docparse 43 个源文件，合计 88 文件、0 处违规（见 verify 输出） |
| 附加：API 集成测试 verbose（PG 门控） | PASS | `EXAMGRAPH_PG_TEST=1 pnpm --filter @examgraph/api exec vitest run --reporter=verbose` 退出码 0，11 条 `api01.integration.test.ts` 全通过，汇总 `Test Files 16 passed (16)`、`Tests 88 passed (88)`；摘录见下 |

**非阻塞观察**
- `streamJobEvents` 的事件轮询与公开签名文件读取直接使用 `pool.query`（未包 `withUserContext`），分别依赖显式 `c.user_id = $2` 归属条件与 HMAC 签名 token。实测跨账号 SSE 404 与应用角色 RLS 行隔离均通过，不影响本轮 AC；若后续要求所有认证业务查询都经 `examgraph_app` 角色兜底，可将 SSE 轮询改为 `withUserContext`（或显式应用角色事务）。
- `api.monthly_usage` 在 API-01 中仅于 ingest 入口读取；实际 Token/字符消耗写入由后续管线批次接线，本轮按既有公开契约以预置用量行触发 422 验证。

### 附加检查命令与完整输出

```bash
cd H:/ExamGraph && EXAMGRAPH_PG_TEST=1 pnpm verify > .tmp/qa-api01/verify.log 2>&1; echo $? > .tmp/qa-api01/verify.exit
cat .tmp/qa-api01/verify.exit
```

```text
0
```

**verify 完整输出**

```text
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
Scope: 9 of 10 workspace projects
packages/schema typecheck$ tsc --noEmit -p tsconfig.json
packages/schema typecheck: Done
apps/web typecheck$ vue-tsc --noEmit -p tsconfig.json
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
packages/db typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck: Done
packages/media typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck: Done
packages/db typecheck: Done
packages/media typecheck: Done
apps/web typecheck: Done
packages/agent typecheck$ tsc --noEmit -p tsconfig.json
packages/eval typecheck$ tsc --noEmit -p tsconfig.json
packages/eval typecheck: Done
packages/agent typecheck: Done
apps/api typecheck$ tsc --noEmit -p tsconfig.json
apps/api typecheck: Done
$ pnpm -r test && vitest run
Scope: 9 of 10 workspace projects
packages/schema test$ vitest run
packages/schema test:  RUN  v5.1.2 H:/ExamGraph/packages/schema
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  81 passed (81)
packages/schema test:    Start at  16:38:06
packages/schema test:    Duration  265ms (import 60%, tests 26%, transform 11%, worker 3%)
packages/schema test: Done
apps/web test$ vitest run
packages/db test$ vitest run
packages/engine test$ vitest run
packages/docparse test$ vitest run
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/packages/docparse
packages/db test:  RUN  v5.1.2 H:/ExamGraph/packages/db
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/packages/engine
apps/web test:  RUN  v5.1.2 H:/ExamGraph/apps/web
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/docparse test:    Start at  16:38:07
packages/docparse test:    Duration  1.21s (import 44%, tests 44%, transform 7%, worker 5%)
packages/docparse test: Done
packages/media test$ vitest run
packages/media test:  RUN  v5.1.2 H:/ExamGraph/packages/media
packages/media test:  Test Files  4 passed (4)
packages/media test:       Tests  35 passed (35)
packages/media test:    Start at  16:38:08
packages/media test:    Duration  338ms (import 70%, tests 16%, transform 10%, worker 4%)
packages/media test: Done
apps/web test:  Test Files  5 passed (5)
apps/web test:       Tests  30 passed (30)
apps/web test:    Start at  16:38:07
apps/web test:    Duration  1.80s (environment 86%, import 9%, tests 3%, transform 2%)
apps/web test: Done
packages/db test:  Test Files  2 passed (2)
packages/db test:       Tests  44 passed (44)
packages/db test:    Start at  16:38:07
packages/db test:    Duration  2.95s (tests 55%, import 43%, worker 1%, transform 1%)
packages/db test: Done
packages/engine test:  Test Files  14 passed (14)
packages/engine test:       Tests  207 passed (207)
packages/engine test:    Start at  16:38:07
packages/engine test:    Duration  40.21s (tests 95%, import 4%, transform 1%)
packages/engine test: Done
packages/agent test$ vitest run
packages/eval test$ vitest run
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/packages/eval
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/packages/agent
packages/eval test:  Test Files  6 passed (6)
packages/eval test:       Tests  32 passed (32)
packages/eval test:    Start at  16:38:47
packages/eval test:    Duration  2.94s (tests 76%, import 19%, transform 3%, worker 2%)
packages/eval test: Done
packages/agent test:  Test Files  13 passed (13)
packages/agent test:       Tests  101 passed (101)
packages/agent test:    Start at  16:38:47
packages/agent test:    Duration  3.54s (tests 51%, import 40%, transform 7%, worker 1%)
packages/agent test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/apps/api
apps/api test: {"level":30,"time":1797323932831,"pid":76036,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1797323932834,"pid":76036,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":2.0580999999999676,"msg":"request completed"}
apps/api test:  Test Files  16 passed (16)
apps/api test:       Tests  88 passed (88)
apps/api test:    Start at  16:38:51
apps/api test:    Duration  8.02s (tests 75%, import 23%, transform 2%, worker 1%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph


 Test Files  14 passed (14)
      Tests  115 passed (115)
   Start at  16:38:59
   Duration  6.20s (tests 91%, import 7%, transform 1%, worker 1%)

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
.tmp/strict-eMBMTa/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-eMBMTa/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-eMBMTa/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-eMBMTa/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
```

```bash
mkdir -p H:/ExamGraph/.tmp/qa-api01 && cd H:/ExamGraph && pnpm schema:check > .tmp/qa-api01/schema-check.log 2>&1; code=$?; echo "EXIT=$code"; cat .tmp/qa-api01/schema-check.log
```

**schema:check 真实输出**

```text
EXIT=0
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

```bash
cd H:/ExamGraph && pnpm db:migrate > .tmp/qa-api01/db-migrate.log 2>&1; code=$?; echo "EXIT=$code"; cat .tmp/qa-api01/db-migrate.log
```

**db:migrate 真实输出**

```text
EXIT=0
$ tsx scripts/db-migrate.ts
== 迁移（目标 localhost:5432/examgraph）==
迁移目录：H:\ExamGraph\packages\db\drizzle
月份分区已就绪
已应用迁移数：2
迁移完成
```

```bash
cd H:/ExamGraph && { echo "---tracked env.local---"; (git ls-files --error-unmatch .env.local 2>&1 || true); echo "---secret scan---"; (grep -rnE "(ARK_API_KEY=|sk-[A-Za-z0-9]{16,}|-----BEGIN [A-Z ]*PRIVATE KEY)" .env.example apps/api/src packages/db/src/schema.ts packages/db/drizzle/0001_api01.sql || echo "NO_SECRET_PATTERN_MATCHES"); echo "---package diff name-only---"; git diff --name-only -- package.json pnpm-lock.yaml apps/api/package.json packages/engine/package.json packages/docparse/package.json; echo "---schema diff name-only---"; git diff --name-only -- packages/schema; echo "(end)"; echo "---routes---"; grep -rnE "app\.(get|post|delete|put|patch)\(" apps/api/src/routes apps/api/src/server.ts; }
```

**无密钥/依赖/路由真实输出**

```text
---tracked env.local---
error: pathspec '.env.local' did not match any file(s) known to git
Did you forget to 'git add'?
---secret scan---
NO_SECRET_PATTERN_MATCHES
---package diff name-only---
---schema diff name-only---
(end)
---routes---
apps/api/src/routes/courses.ts:247:  app.get('/api/v1/courses', async (request, reply) => {
apps/api/src/routes/courses.ts:265:  app.post('/api/v1/courses', { config: { rateBucket: 'courseCreate' } }, async (request, reply) => {
apps/api/src/routes/courses.ts:279:  app.post(
apps/api/src/routes/courses.ts:365:  app.get('/api/v1/courses/:id/graph', async (request, reply) => {
apps/api/src/routes/courses.ts:386:  app.get('/api/v1/courses/:id/doc-pages', async (request, reply) => {
apps/api/src/routes/courses.ts:408:  app.get('/api/v1/courses/:id/pages/:docId/:pageName', async (request, reply) => {
apps/api/src/routes/courses.ts:441:  app.get('/api/v1/courses/:id/state', async (request, reply) => {
apps/api/src/routes/courses.ts:460:  app.post('/api/v1/courses/:id/state', async (request, reply) => {
apps/api/src/routes/courses.ts:513:  app.get('/api/v1/courses/:id/quiz', async (request, reply) => {
apps/api/src/routes/courses.ts:545:  app.post('/api/v1/grade', async (request, reply) => {
apps/api/src/routes/courses.ts:566:  app.post('/api/v1/courses/:id/events', async (request, reply) => {
apps/api/src/routes/courses.ts:607:  app.get('/api/v1/files/:token', { config: { public: true } }, async (request, reply) => {
apps/api/src/routes/jobs.ts:54:  app.post(
apps/api/src/routes/jobs.ts:127:  app.get('/api/v1/jobs/:jobId/events', async (request, reply) => {
apps/api/src/routes/jobs.ts:157:  app.delete('/api/v1/jobs/:jobId', async (request, reply) => {
apps/api/src/server.ts:139:  app.get('/health', async () => ({ status: 'ok' as const, version: API_VERSION }));
```

```bash
cd H:/ExamGraph && ls -l apps/api/src/routes/courses.ts apps/api/src/routes/jobs.ts apps/api/src/sse.ts packages/db/drizzle/0001_api01.sql
```

**artifacts 真实输出**

```text
-rw-r--r-- 1 lx8nb 197609 25703 Dec 15 16:30 apps/api/src/routes/courses.ts
-rw-r--r-- 1 lx8nb 197609  6333 Dec 15 16:31 apps/api/src/routes/jobs.ts
-rw-r--r-- 1 lx8nb 197609  6467 Dec 15 16:31 apps/api/src/sse.ts
-rw-r--r-- 1 lx8nb 197609 10211 Dec 15 16:19 packages/db/drizzle/0001_api01.sql
```

```bash
cd H:/ExamGraph && EXAMGRAPH_PG_TEST=1 pnpm --filter @examgraph/api exec vitest run --reporter=verbose > .tmp/qa-api01/api-tests-verbose.log 2>&1; code=$?; { echo "EXIT=$code"; grep -E "api01\.integration\.test\.ts|Test Files  16|Tests  88" .tmp/qa-api01/api-tests-verbose.log | grep -v "^stderr\|^stdout"; } > .tmp/qa-api01/api-verbose.out 2>&1; cat .tmp/qa-api01/api-verbose.out
```

**API 集成 verbose 摘录真实输出**

```text
EXIT=0
 ✓ src/api01.integration.test.ts > API-01 真实入口集成验收 > AC3 请求级错误与可恢复解析告警在 API 边界正确区分 380ms
 ✓ src/api01.integration.test.ts > API-01 真实入口集成验收 > AC4 文本请求恰好 8 MB 受理、多一字节 413 PAYLOAD_TOO_LARGE 146ms
 ✓ src/api01.integration.test.ts > API-01 真实入口集成验收 > AC4 multipart 单文件恰好 200 MB 受理、多一字节 413 PAYLOAD_TOO_LARGE 388ms
 ✓ src/api01.integration.test.ts > API-01 真实入口集成验收 > AC1 带 Last-Event-ID 的鉴权重连补发断线事件且续传不重不漏，跨账号拒绝 4300ms
 ✓ src/api01.integration.test.ts > API-01 真实入口集成验收 > AC2 空闲 SSE 按间隔发送 : ping 注释心跳，不占业务事件序号 613ms
 ✓ src/api01.integration.test.ts > API-01 真实入口集成验收 > AC5 双账号隔离：图谱/布局/位图/状态/事件/SSE 越权 404，应用角色 RLS 行隔离 206ms
 ✓ src/api01.integration.test.ts > API-01 真实入口集成验收 > AC5 按用户限流：5/天创建、3/小时 ingest、60/分一般接口返回 429 406ms
 ✓ src/api01.integration.test.ts > API-01 真实入口集成验收 > AC5 pino 默认 logger 脱敏：请求正文、文本与答案标记不出现在日志 115ms
 ✓ src/api01.integration.test.ts > API-01 真实入口集成验收 > AC5 月额度耗尽返回 422 与恢复时间，重置后恢复 46ms
 ✓ src/api01.integration.test.ts > API-01 真实入口集成验收 > AC6 诊断取题投影、服务端判分（显式/默认容差）与状态保存读回 264ms
 ✓ src/api01.integration.test.ts > API-01 真实入口集成验收 > §7.1 图谱章节筛选、页面布局与位图读取、任务取消 204 117ms
 Test Files  16 passed (16)
      Tests  88 passed (88)
```

## 八、规格疑问（可选）

无。未发现 `feature_list.json` 中 API-01 的验收项与 `examgraph.md` 冲突或无法机器判定之处；公开契约与 D2/D3/D4/D5/D7 口径均可由本轮实际操作验证。非阻塞观察见 §七。

## 九、结论摘要

API-01 round 1 总判定 PASS：AC1–AC6 全 PASS，批次附加检查全过（`EXAMGRAPH_PG_TEST=1 pnpm verify` 退出 0、`schema:check` 32/32、边界 88 文件 0 违规）。
独立真实进程 HTTP/SSE 证据覆盖断线重放、真实 15 秒心跳、错误边界、8 MB/200 MB 精确大小边界、双账号隔离与 RLS、限流/月额度、日志脱敏、T7 取题/判分/状态恢复及全部 tasks/artifacts。
无影响其他 feature 的失败或阻塞；建议按流程归档并提交，非阻塞观察已记录（SSE 轮询直接池查询、月用量写入属后续管线批次）。
