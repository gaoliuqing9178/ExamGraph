# 开发日报 · API-01 · 2026-12-15

本轮在负责人「消失一段时间、全部决策由开发 Agent 执行并至少推进 4 个 feature」的授权下推进，第三项交付为 `API-01`（T6，8h，课程创建、文档上传、任务启动、SSE 事件流与断线重放、限流与配额）。独立验收由未参与实现、全新上下文的子代理完成 round 1，AC1–AC6 全部 PASS，报告见 [qa_reports/API-01-round1.md](../qa_reports/API-01-round1.md)。代码、迁移、测试与验收报告已按 feature 提交（`0f276cd`）；共享状态、验收索引、交接文档与本日报见随后归档提交。

## 完成

- 交付 `apps/api/src/server.ts` 可测试工厂 `buildServer`：`/api/v1` 统一 Bearer subject 认证、按用户滑动窗口限流、统一错误体与 pino 默认脱敏；保留 `/health` 公开。
- 交付 `apps/api/src/routes/courses.ts`：课程创建/列表、multipart 文档上传（`pdf|pptx|image`、`scanned`/`isScanned` 兼容、200 MB 上限与 ≤8 MB 同步格式校验、降级诊断入库）、图谱/布局/位图读取、PDF 5 分钟签名 URL、状态增量写入与读回、quiz 答前投影、`/grade` 服务端容差判分、学习事件批量上报。
- 交付 `apps/api/src/routes/jobs.ts` 与 `sse.ts`：`ingest` 创建 queued graph job（注入 `jobRunner` 钩子）、`GET /jobs/:jobId/events` 按 `job_events` 序号重放与在线推送、`Last-Event-ID` 续传、15 s `: ping` 注释心跳、事件先 Zod 后推送/落库、`DELETE /jobs/:jobId` 幂等取消。
- 交付 `apps/api/src/validation.ts`、`multipart.ts`、`signed-url.ts`、`storage.ts`、`rate-limit.ts`、`auth.ts`、`errors.ts`、`http.ts`、`config.ts` 及单元测试；`apps/api/src/db.ts` 增加 `withUserContext` 事务内应用角色与 `app.user_id`。
- 迁移 `packages/db/drizzle/0001_api01.sql`：新增 `api` schema 5 表（完整载荷事实源、用量、文档诊断）与 `doc_kind` 枚举值 `image`；启用 16 张公开表 + 5 张 API 表 RLS，创建 `examgraph_app`（NOBYPASSRLS）。
- 新增 7 个单元测试文件（multipart、rate-limit、signed-url、errors、auth、storage、sse，共 21 条）与 `api01.integration.test.ts` 11 条真实 Postgres 集成验收。

## 独立验收

round 1 总判定 PASS，AC1–AC6 全 PASS：

- **AC1**：`Last-Event-ID` 只补发游标后事件（seq 2,3 与 5,6,7），完整重放与 `job_events` 逐项一致、无漏发重复；跨账号重放 404、匿名 401、非法游标 400；畸形/未知事件被 Zod 跳过。
- **AC2**：真实默认配置捕获原始 `text/event-stream` 字节流 `: ping\n\n` 两次（首跳 15056 ms、间隔 15055 ms），无 `id:`，心跳后业务事件从 `id: 1` 开始。
- **AC3**：400 `INVALID_PAYLOAD`、415 `UNSUPPORTED_FORMAT`（`.ppt`/坏包）、429 `RATE_LIMITED`（带 `Retry-After`）、422 `PARSE_FAILED` 统一错误体符合 §7.3；可局部解析 2 页 PDF 返回 202 且 `parse_status=degraded`、带 `ocr_degraded` 诊断。
- **AC4**：文本 8388608 B 受理 202 / 8388609 B 返回 413 `PAYLOAD_TOO_LARGE`；multipart 单文件 209715200 B 受理 202 并落盘同大小 / 209715201 B 返回 413 且不落库。
- **AC5**：双账号 10 类越权访问 404 且无标记泄漏；`examgraph_app`（NOBYPASSRLS）+ `app.user_id` 行隔离与 21 张表 RLS 实测通过；5/天、3/小时、60/分均触发 429；Token/TTS 月额度 422 含恢复时间；8 类日志正文标记命中 0、无 Bearer 泄漏。
- **AC6**：`usage/chapter/nodeId` 取题投影省略 `answerKey/explanation/numericTolerance`；默认容差 2 与显式容差 0.5 边界判分正确；状态增量保存、DB 同步、新实例读回一致并可继续取题/判分。
- **附加检查**：独立 `EXAMGRAPH_PG_TEST=1 pnpm verify` 退出 0（apps/api 16 文件 88 测试含 11 条集成实跑、根 14 文件 115 测试、边界 88 文件 0 违规、strict 正反例通过）；`pnpm schema:check` 32/32 一致；`pnpm db:migrate` 幂等；公开表 16 张 + api 5 表契约保持；无新增依赖、无密钥入库；验收全程未改源码/测试/规格。

开发方本地共执行 24 个守卫变异，24/24 被测试拦截。

## 关键决策

- **登录来源（D4/D5）**：`/api/v1` 统一 `Authorization: Bearer <subject>`（subject 规则 `[A-Za-z0-9._:-]{1,128}`），首次请求惰性建 `users` 行；根 `/health` 与签名文件读取公开。
- **完整载荷事实源（D5）**：`api.course_graphs` / `api.user_study_state` / `api.quiz_payloads` / `api.document_meta` / `api.monthly_usage` 承载完整对象，公开 16 表结构与关系索引不变（仅 `doc_kind` 增 `image`）。
- **上传与签名 URL（D2/D3）**：上传 multipart 文本字段 `kind`、可选 `scanned`（兼容 `isScanned`）、单文件 `file`；≤8 MB 同步格式校验，>8 MB 待管线解析；PDF 返回相对路径 `/api/v1/files/<HMAC token>`（300 s TTL，无需 Bearer）。
- **状态与题目投影（D3/D4）**：状态补丁按键合并、持久化并同步已知节点到 `user_node_state`；quiz 答前投影省略敏感字段，`/grade` 服务端读完整题并调用 ENGINE-09。
- **任务/SSE（D7）**：`ingest` 创建 queued job 并通过 `jobRunner` 注入钩子留给后续管线执行；SSE 仅读 `job_events`，心跳不占 seq；取消为幂等置 `cancelled`（已完成/失败不改）。
- **限流与月配额**：进程内按用户滑动窗口 5/天、3/小时、60/分；月额度读 `api.monthly_usage`，超限返回 422 + `resetsAt`；额度通过环境变量注入。
- **非阻塞观察**：SSE 轮询与公开签名文件读取直接用 `pool.query`（分别依赖显式 `c.user_id` 过滤与 HMAC token，跨账号 404 与 RLS 实测通过）；`api.monthly_usage` 实际消耗写入由后续管线批次 S12 接入。

## 遗留问题

无阻塞项。上述两项非阻塞观察已记入 handoff §一归档段落与 §十一 API-01 口径。

## 下一步

API-01 已完成归档；`API-03`（T8，5h，计划接口：写用户状态、计算含二次判定的 Plan、dry-run 预览、计划落库保留最近 20 份）依赖 `ENGINE-10`、`API-01` 已满足，继续按负责人授权推进。
