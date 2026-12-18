# 验收报告 · WEB-02

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | WEB-02 |
| feature_title | 课程列表与创建页：拖拽多文件上传、进度、授权勾选、隐私告知弹窗 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-13 / T7** |
| 报告生成时间 | 2026-12-18 15:23 |
| 代码基线 | dev 分支 `git rev-parse HEAD` = `6e53a588d4b107107d6e46757aabbac05dad5a39` + 派工单列出的未提交候选工作区变更；`git status --porcelain` 共 36 行（23 修改、2 删除、11 未跟踪），验收前后一致，验收方未修改任何候选文件 |
| 验收方 | 独立验收子代理（QA-WEB02-WEB04） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 真实 Chromium → Vite → 真实 Fastify API → 真实 Postgres 上传 2 个真实 PPTX 夹具 + 1 个真实 PDF 夹具，界面列出 3 项（pptx/pptx/pdf），跳转 `/c/:id/import/:jobId`；DB 查询该用户课程 1 行、documents 3 行且全部归属同一 `course_id`（§六 AC1）。 |
| AC2 | PASS | 新账号（`privacyAck:false`）首次上传前弹出告知框，文案含「文字与部分图片」「不用于训练」「仅你可见」「可随时删除」；取消时课程/上传请求均 0 且 DB 课程/文档均 0；确认前按钮禁用、勾选告知后启用，确认后请求带 `licenseAck:true` 与 `Authorization: Bearer <subject>`、3 次上传请求，localStorage `privacyAck:true`（§六 AC2）。 |
| AC3 | PASS | 浏览器上传 `legacy.ppt` 后 toast 与文件错误区均显示「不支持 .ppt 旧格式（legacy.ppt），请另存为 .pptx 后再上传」，未加入文件列表、未发任何课程/上传请求（§六 AC3）。 |
| AC4 | PASS | 前端上限与 API 常量均为 `209715200`（200×1024×1024）；真实浏览器中恰好 200 MB 文件被受理且无错误，200 MB+1 字节被拒绝并提示「超过 200 MB 上限」；真实 API 恰好 200 MB 返回 202 且落盘 209715200 B，200 MB+1 返回 413 `PAYLOAD_TOO_LARGE` 且数据库文档数不变（§六 AC4）。 |

> 总判定规则：全部 AC 为 PASS 且附加检查全过 → `PASS`。

## 三、通过 / 失败原因

全部 AC 达成，无 FAIL/BLOCKED。

- AC1：真实夹具 `01-overview.pptx`、`empty-slide.pptx`、`notes.pdf` 通过浏览器多选上传，3 个文件行 `data-kind` 为 pptx/pptx/pdf；最终 DB `public.courses` 该账号 1 行、`public.documents` 3 行且 `course_id` 均等于 `c_d621e92b-da9f-4630-b3f5-e44bd5b68aa2`（§六 AC1 原文输出）。
- AC2：告知文本原文为「解析需要把课件中的文字与部分图片发送至 AI 服务（不用于训练）；你的课件仅你可见，可随时删除。」；取消分支实测请求数 0/0、DB 课程 0/文档 0、`privacyAck=false`；确认分支实测 `POST /api/v1/courses` 体 `{"name":"QA-WEB02-1797578062582","licenseAck":true}`、3 个上传请求均带同一 Bearer subject，`localStorage` 写入 `privacyAck:true, privacyAckSubject:<subject>, privacyAckVersion:"v1"`。候选组件测试另覆盖「已确认账号再次上传不再弹出告知」（17 个定向单测通过，§七）。
- AC3：候选 e2e 与独立真实栈脚本均实测 `.ppt` 返回可读错误且不发请求，toast/错误区文本含「请另存为 .pptx」（§六 AC3）。
- AC4：`MAX_FILE_BYTES === MAX_UPLOAD_BYTES === 209715200`；浏览器合成精确大小 File（`size` 属性实测保留 209715200）受理、+1 字节拒绝；真实 API 精确 200 MB 的 multipart 文件字段字节数 209715200 受理并落盘 209715200 B，+1 字节返回 413 `PAYLOAD_TOO_LARGE`、`details.limitBytes=209715200`，DB 文档仍为 1 行。注：真实 API 脚本中精确/超限请求的整个 HTTP 请求体字节数实测分别为 209715473 / 209715474（+1），文件字段本身分别为 209715200 / 209715201，落盘大小 209715200 与 413 互为佐证。

## 四、复现步骤

> 环境：Windows 11 + Git Bash、Node v22.20.0、pnpm 11.1.3；Docker Desktop 已启动，`examgraph-postgres` 映射主机 `15432`；迁移已应用。独立验收脚本位于验收机临时目录（非仓库文件），未向候选工作区新增/修改任何文件。以下命令逐字可复制执行。

```bash
cd H:/ExamGraph

# 0) 环境核对与依赖（Postgres 15432）
docker port examgraph-postgres
pnpm install

# 1) 批次附加检查：全量 verify（开启 Postgres 集成门控）与 Zod 导出
EXAMGRAPH_TEST_DATABASE_URL=postgresql://examgraph:examgraph_dev@localhost:15432/examgraph EXAMGRAPH_PG_TEST=1 pnpm verify
pnpm schema:export
pnpm schema:check

# 2) 候选 Playwright e2e（mock API，自起 Vite 4273 与 mock 4274）
pnpm --filter @examgraph/web exec playwright test e2e/web02-web04.spec.ts

# 3) 独立真实栈验收：真实 Fastify API(4280)+真实 Postgres(15432) + Vite(4273 代理 4280)
pnpm --filter @examgraph/schema build   # 本地被忽略的 dist 缓存旧，需含 ExamDateSchema 导出

# 终端 A（Git Bash）：
cd /tmp && env -u S3_ENDPOINT -u S3_ACCESS_KEY_ID -u S3_SECRET_ACCESS_KEY -u S3_BUCKET -u MINIO_BUCKET \
  DATABASE_URL=postgresql://examgraph:examgraph_dev@localhost:15432/examgraph \
  PORT=4280 HOST=127.0.0.1 LOG_LEVEL=warn \
  H:/ExamGraph/node_modules/.bin/tsx H:/ExamGraph/apps/api/src/server.ts

# 终端 B（Git Bash）：
cd H:/ExamGraph/apps/web && VITE_API_PROXY=http://127.0.0.1:4280 \
  ./node_modules/.bin/vite --host 127.0.0.1 --port 4273 --strictPort

# 终端 C：独立真实浏览器脚本（覆盖 WEB-02 AC1–AC4 前端 + WEB-04 AC1–AC3）
cd H:/ExamGraph && node "C:/Users/lx8nb/AppData/Local/Temp/qa-web0204-real.cjs"

# 4) WEB-02 AC4 后端边界（终端 A 的 API 仍在运行）
cd H:/ExamGraph && node "C:/Users/lx8nb/AppData/Local/Temp/qa-web0204-ac4-api.cjs"

# 5) 候选定向单测（补充核对，不替代独立执行）
pnpm --filter @examgraph/web exec vitest run src/views/CourseNew.test.ts src/views/Setup.test.ts src/lib/uploads.test.ts

# 6) 清理本次 QA 数据（示例；脚本结束时已删除其创建的用户）
docker exec examgraph-postgres psql -U examgraph -d examgraph -c "delete from public.users where id like 'qa_web02_r1_%';"
rm -rf /tmp/.tmp/api-objects
```

**独立脚本关键实现（完整文件已在上述临时路径落盘）**
- `qa-web0204-real.cjs`：`playwright-core.chromium.launch()` 启动真实浏览器；`context.addInitScript` 仅在 localStorage 为空时写入 `{subject, privacyAck:false}` 模拟新账号；用 `page.setInputFiles` 上传仓库真实夹具；用 `page.on('request')` 记录课程/文档请求体、`Authorization` 与 URL；用 `pg.Client` 直连 `localhost:15432` 查询 `public.courses`、`public.documents`、`api.user_study_state`；AC4 前端边界通过 `DataTransfer` + `Object.defineProperty(file,'size',...)` 在浏览器内构造恰好 200 MB/多 1 字节的 File 并触发 `change`。
- `qa-web0204-ac4-api.cjs`：以流式 `http.request` 向 `http://127.0.0.1:4280/api/v1/courses/:id/documents` 发送 multipart，文件字段精确 209715200 B 与 209715201 B，查询 DB 行数并在落盘路径 `statSync` 核对字节数；结束时删除自建用户。
- 临时脚本位置：`C:/Users/lx8nb/AppData/Local/Temp/qa-web0204-real.cjs`、`C:/Users/lx8nb/AppData/Local/Temp/qa-web0204-ac4-api.cjs`；完整运行日志：`/tmp/qa-web-real-browser.log`、`/tmp/qa-web-ac4-api.log`、`/tmp/qa-web-verify.log`、`/tmp/qa-web-schemacheck.log`、`/tmp/qa-web-e2e.log`。

**复现稳定性**：每次必现。首次运行独立脚本时，验收脚本自身对 `target-pair` 的 `textContent` 未做空白规范化导致 WEB-04 AC2 误报（浏览器模板输出为 ` (0.70,5) ` 等，可见文本语义正确），仅修正验收临时脚本的 trim 后复跑，全部检查 PASS；未修改候选仓库任何文件或断言。真实 API 200 MB 边界脚本复跑 2 次结果一致。脚本每次使用唯一随机 subject/course 并在 finally/收尾清理；清理后 `qa_web02_r1_%` 用户 0 行。

**最小复现数据**：
- 真实样本：`data/fixtures/pptx/computer-networks/01-overview.pptx`、`data/fixtures/pptx/empty-slide.pptx`、`data/fixtures/pptx/linear-algebra/notes.pdf`。
- 旧格式：内存构造 `{ name: 'legacy.ppt', mimeType: 'application/vnd.ms-powerpoint', buffer: Buffer.from('legacy-old-ppt') }`。
- 边界：`size = 200*1024*1024` 与 `200*1024*1024+1` 的 File（见 §六 AC4）。
- 环境变量：`EXAMGRAPH_TEST_DATABASE_URL=postgresql://examgraph:examgraph_dev@localhost:15432/examgraph`、`EXAMGRAPH_PG_TEST=1`。

## 五、解决方案

不适用：本轮 WEB-02 AC1–AC4 与批次附加检查全部 PASS，无 FAIL/BLOCKED 修复项。

**验收复跑清单**（后续改动 `apps/web/src/views/CourseNew.vue`、`apps/web/src/components/UploadDropzone.vue`、`apps/web/src/lib/uploads.ts`、`apps/web/src/settings.ts`、`apps/web/src/api/client.ts`、`apps/api/src/routes/courses.ts`、`apps/api/src/state.ts` 或 `packages/schema/src/user.ts` 后需重跑）
- WEB-02 AC1、AC2、AC3、AC4；
- `EXAMGRAPH_TEST_DATABASE_URL=... EXAMGRAPH_PG_TEST=1 pnpm verify`、`pnpm schema:export && pnpm schema:check`；
- Playwright `e2e/web02-web04.spec.ts` 与独立真实栈脚本（含 WEB-04 AC1–AC3）。

## 六、证据附录

> 以下命令均为本轮验收方亲自执行；输出为终端原文，未改写。完整日志路径见 §四。

### AC1

**执行命令**

```bash
cd H:/ExamGraph && node "C:/Users/lx8nb/AppData/Local/Temp/qa-web0204-real.cjs"
```

**真实输出**（该次运行中与 AC1 对应的原始行）

```text
CHECK web02_ac1_three_mixed_files_listed: PASS :: [{"name":"01-overview.pptx","kind":"pptx","status":"pending"},{"name":"empty-slide.pptx","kind":"pptx","status":"pending"},{"name":"notes.pdf","kind":"pdf","status":"pending"}]
CHECK web02_ac1_one_course_three_documents: PASS :: {"courseCount":1,"courses":[{"id":"c_d621e92b-da9f-4630-b3f5-e44bd5b68aa2","user_id":"qa_web02_r1_1797578062582","name":"QA-WEB02-1797578062582","license":"user-upload-private","status":"parsing"}],"documentCount":3,"documents":[{"id":"d_581135b8-9567-4a3a-91cd-c85f357ffbf5","course_id":"c_d621e92b-da9f-4630-b3f5-e44bd5b68aa2","kind":"pptx","filename":"01-overview.pptx","pages":144,"parse_status":"uploaded"},{"id":"d_12d80059-671e-4b06-b4d9-202fbfdc7a78","course_id":"c_d621e92b-da9f-4630-b3f5-e44bd5b68aa2","kind":"pptx","filename":"empty-slide.pptx","pages":1,"parse_status":"uploaded"},{"id":"d_34a80150-b2b0-455b-8d49-df6b9d3f81c4","course_id":"c_d621e92b-da9f-4630-b3f5-e44bd5b68aa2","kind":"pdf","filename":"notes.pdf","pages":116,"parse_status":"uploaded"}],"courseIdFromUrl":"c_d621e92b-da9f-4630-b3f5-e44bd5b68aa2"}
```

**判定**：PASS（2 pptx + 1 pdf 合并入同一课程；`courses` 1 行、`documents` 3 行，kind 为 pptx/pptx/pdf，全部 `course_id` 一致）

### AC2

**执行命令**

```bash
cd H:/ExamGraph && node "C:/Users/lx8nb/AppData/Local/Temp/qa-web0204-real.cjs"
```

**真实输出**（该次运行中与 AC2 对应的原始行）

```text
CHECK web02_ac2_notice_text: PASS :: {"notice":"解析需要把课件中的文字与部分图片发送至 AI 服务（不用于训练）；你的课件仅你可见，可随时删除。","modalList":["会发送到 AI 服务的只有抽取出的文字与部分图片；原始文件不出服务端存储。","课件仅你可见，不进入公共索引、不用于训练、不做跨用户推荐。","你可以随时在设置页删除课程，24 小时内物理清除。"]}
CHECK web02_ac2_reject_no_requests_no_rows: PASS :: {"coursePosts":0,"uploadPosts":0,"dbCourses":0,"dbDocuments":0,"localStorage":{"subject":"qa_web02_r1_1797578062582","privacyAck":false}}
CHECK web02_ac2_confirm_requires_checkbox: PASS :: {"confirmDisabledBefore":true,"confirmDisabledAfter":false}
CHECK web02_ac2_confirm_settings_and_licenseAck: PASS :: {"finalUrl":"http://127.0.0.1:4273/c/c_d621e92b-da9f-4630-b3f5-e44bd5b68aa2/import/j_c02e4fe6-cb3d-45ba-a578-9670f5491157","coursePosts":[{"url":"http://127.0.0.1:4273/api/v1/courses","body":"{\"name\":\"QA-WEB02-1797578062582\",\"licenseAck\":true}","auth":"Bearer qa_web02_r1_1797578062582"}],"uploadPosts":[{"url":"http://127.0.0.1:4273/api/v1/courses/c_d621e92b-da9f-4630-b3f5-e44bd5b68aa2/documents","auth":"Bearer qa_web02_r1_1797578062582","kind":null},{"url":"http://127.0.0.1:4273/api/v1/courses/c_d621e92b-da9f-4630-b3f5-e44bd5b68aa2/documents","auth":"Bearer qa_web02_r1_1797578062582","kind":null},{"url":"http://127.0.0.1:4273/api/v1/courses/c_d621e92b-da9f-4630-b3f5-e44bd5b68aa2/documents","auth":"Bearer qa_web02_r1_1797578062582","kind":null}],"localStorage":{"subject":"qa_web02_r1_1797578062582","privacyAck":true,"privacyAckAt":"2026-12-18T07:14:23.860Z","privacyAckSubject":"qa_web02_r1_1797578062582","privacyAckVersion":"v1"}}
```

**判定**：PASS（告知文本含外发文字/部分图片、不用于训练、私有可见与可删除；拒绝时无请求无入库；确认后携带 `licenseAck:true` 授权并写 settings）

### AC3

**执行命令**

```bash
cd H:/ExamGraph && node "C:/Users/lx8nb/AppData/Local/Temp/qa-web0204-real.cjs"
```

**真实输出**（该次运行中与 AC3 对应的原始行）

```text
CHECK web02_ac3_legacy_ppt_toast_no_upload: PASS :: {"toastText":"不支持 .ppt 旧格式（legacy.ppt），请另存为 .pptx 后再上传","toastCandidates":["不支持 .ppt 旧格式（legacy.ppt），请另存为 .pptx 后再上传"],"fileErrors":"不支持 .ppt 旧格式（legacy.ppt），请另存为 .pptx 后再上传","acceptedFiles":0,"uploadRequests":0,"courseRequests":0}
```

**判定**：PASS（toast 与文件错误区文案含「请另存为 .pptx」，未加入列表且无上传/建课请求）

### AC4

**执行命令 A（前后端上限常量一致性）**

```bash
cd H:/ExamGraph && pnpm exec tsx -e "import { MAX_FILE_BYTES } from './apps/api/src/config.ts'; import { MAX_UPLOAD_BYTES } from './apps/web/src/lib/uploads.ts'; console.log(JSON.stringify({apiMaxFileBytes: MAX_FILE_BYTES, webMaxUploadBytes: MAX_UPLOAD_BYTES, equal: MAX_FILE_BYTES === MAX_UPLOAD_BYTES, expected: 200*1024*1024}))"
```

**真实输出 A**

```text
{"apiMaxFileBytes":209715200,"webMaxUploadBytes":209715200,"equal":true,"expected":209715200}
```

**执行命令 B（真实浏览器前端边界）**

```bash
cd H:/ExamGraph && node "C:/Users/lx8nb/AppData/Local/Temp/qa-web0204-real.cjs"
```

**真实输出 B**

```text
CHECK web02_ac4_frontend_boundary_exact_and_over: PASS :: {"exactInject":{"preserved":209715200},"listAfterExact":1,"exactErrors":0,"overToastText":"文件「over-200mb.pdf」超过 200 MB 上限，请压缩或拆分后再上传","listAfterOver":1,"ac4ErrorsText":"文件「over-200mb.pdf」超过 200 MB 上限，请压缩或拆分后再上传","uploadRequestsFromUiPrecheck":0}
```

**执行命令 C（真实 API 字节边界）**

```bash
cd H:/ExamGraph && node "C:/Users/lx8nb/AppData/Local/Temp/qa-web0204-ac4-api.cjs"
```

**真实输出 C**

```text
CHECK web02_ac4_api_exact_200mb_and_plus1 {"create":{"status":201,"body":{"courseId":"c_09759d59-22fd-4621-956b-ff0f55a265a6"}},"exact":{"status":202,"sentBytes":209715473,"body":{"docId":"d_8918af8f-d65c-4ecd-94c9-89475c1b310d","uploadUrl":"/api/v1/files/eyJjb3Vyc2VJZCI6ImNfMDk3NTlkNTktMjJmZC00NjIxLTk1NmItZmYwZjU1YTI2NWE2IiwiZG9jSWQiOiJkXzg5MThhZjhmLWQ2NWMtNGVjZC05NGM5LTg5NDc1YzFiMzEwZCIsImV4cCI6MTc5NzU3ODU5NX0.Mu670v1nf8fiTF6lKW8b1OBnl965mHbJiM1vf3TGpEM"}},"exactDb":{"count":1,"rows":[{"id":"d_8918af8f-d65c-4ecd-94c9-89475c1b310d","kind":"pdf","filename":"exact-200mb.pdf","pages":0,"parse_status":"pending","storage_key":"c_09759d59-22fd-4621-956b-ff0f55a265a6/source/d_8918af8f-d65c-4ecd-94c9-89475c1b310d.pdf"}],"storedPath":"C:\\Users\\lx8nb\\AppData\\Local\\Temp\\.tmp\\api-objects\\c_09759d59-22fd-4621-956b-ff0f55a265a6\\source\\d_8918af8f-d65c-4ecd-94c9-89475c1b310d.pdf","storedBytes":209715200},"over":{"status":413,"sentBytes":209715474,"body":{"error":{"code":"PAYLOAD_TOO_LARGE","message":"单文件超过 200 MB 上限","retryable":false,"details":{"limitBytes":209715200}}}},"afterOverDb":{"count":1}}
EXACT_SENT_BYTES 209715473 STORED_BYTES 209715200
OVER_BODY {"error":{"code":"PAYLOAD_TOO_LARGE","message":"单文件超过 200 MB 上限","retryable":false,"details":{"limitBytes":209715200}}}
CHECK web02_ac4_api_boundary: PASS
SUBJECT qa_web02_r1_ac4_1797578294414
```

**判定**：PASS（常量口径一致；前端恰好 200 MB 受理、+1 字节拒绝并提示 200 MB；真实 API 恰好 200 MB 202 并落盘 209715200 B，+1 字节 413 `PAYLOAD_TOO_LARGE` 且 DB 文档数保持 1）

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify`（共同基线 + Postgres 集成） | PASS（退出码 0） | 命令 `EXAMGRAPH_TEST_DATABASE_URL=postgresql://examgraph:examgraph_dev@localhost:15432/examgraph EXAMGRAPH_PG_TEST=1 pnpm verify`；lint/typecheck/test/check:boundaries/check:strict/--negative 全过，原始输出见本节「全量 verify 原文」 |
| Zod 导出与一致性 | PASS | `pnpm schema:export` 退出 0、导出 32 份，前后 `packages/schema/schemas/*.json` SHA-256 完全一致（`SCHEMA_FILES_UNCHANGED`）；`pnpm schema:check` 32/32 一致、退出 0，原文见本节「schema 导出与检查原文」 |
| 本 feature 公开契约 | PASS | 路由/字段未破坏：`packages/schema/src/index.ts` 导出 `ExamDateSchema`/`ScopeTextSchema`，`UserStudyStateSchema` 新增可选 `examDate`/`scopeText`（未改既有字段）；API 仍为 `POST /api/v1/courses`、`POST /api/v1/courses/:id/documents`、`GET/POST /api/v1/courses/:id/state` 等原路径（grep 证据见下）；Web 11 条路由路径不变；`apps/web/package.json` 与 `pnpm-lock.yaml` 无 diff（未引入依赖） |
| 无密钥入库 | PASS | 对 37 个变更/新增路径扫描私钥/AWS AKIA/GitHub/Slack/OpenAI 样式密钥，结果 `NO_SECRET_MATCHES_IN_CHANGED_FILES (37 paths)`；`git ls-files .env .env.local` 仅跟踪 `.env.example`（未跟踪 `.env.local`）；命令与输出见下 |
| ADR-3 包边界 | PASS | `pnpm check:boundaries`：schema 13 文件 0 命中、engine 32 文件 0 命中、docparse 43 文件 0 命中，合计 88 文件 0 违规（全量 verify 原文） |
| 候选测试补充核对（非替代独立证据） | PASS | Playwright e2e 3 passed；定向 Web 单测 3 文件 17 passed；输出见下。逐 AC 独立行为证据见 §六 的真实栈脚本与 API 边界脚本 |

**公开契约 grep 原文**

```text
$ grep -nE "app\.(get|post)\('/api/v1/courses(/|'|/:id/state)" apps/api/src/routes/courses.ts
162:  app.get('/api/v1/courses', async (request, reply) => {
180:  app.post('/api/v1/courses', { config: { rateBucket: 'courseCreate' } }, async (request, reply) => {
280:  app.get('/api/v1/courses/:id/graph', async (request, reply) => {
301:  app.get('/api/v1/courses/:id/doc-pages', async (request, reply) => {
323:  app.get('/api/v1/courses/:id/pages/:docId/:pageName', async (request, reply) => {
356:  app.get('/api/v1/courses/:id/state', async (request, reply) => {
375:  app.post('/api/v1/courses/:id/state', async (request, reply) => {
428:  app.get('/api/v1/courses/:id/quiz', async (request, reply) => {
481:  app.post('/api/v1/courses/:id/events', async (request, reply) => {

$ grep -nE "ExamDateSchema|ScopeTextSchema|examDate\??:|scopeText\??:" packages/schema/src/index.ts packages/schema/src/user.ts packages/schema/schemas/UserStudyState.json
packages/schema/src/index.ts:138:  ExamDateSchema,
packages/schema/src/index.ts:144:  ScopeTextSchema,
packages/schema/src/user.ts:113:export const ExamDateSchema = z
packages/schema/src/user.ts:119:export const ScopeTextSchema = z.string();
packages/schema/src/user.ts:135:  examDate: ExamDateSchema.optional(),
packages/schema/src/user.ts:136:  scopeText: ScopeTextSchema.optional(),

$ grep -nE "path: '/|name: '" apps/web/src/router/index.ts
23:  { path: '/', name: 'home', component: HomeView },
24:  { path: '/new', name: 'new-course', component: CourseNew },
25:  { path: '/c/:id/import/:jobId', name: 'import', component: ImportView },
26:  { path: '/c/:id/setup', name: 'setup', component: Setup },
27:  { path: '/c/:id/quiz', name: 'quiz', component: QuizView },
28:  { path: '/c/:id/plan', name: 'plan', component: PlanView },
29:  { path: '/c/:id/learn/:nodeId', name: 'learn', component: LearnView },
30:  { path: '/c/:id/graph', name: 'graph', component: GraphView },
31:  { path: '/c/:id/list', name: 'list', component: ListView },
32:  { path: '/c/:id/settings', name: 'settings', component: SettingsView },
33:  { path: '/eval', name: 'eval', component: EvalView },
```

**密钥扫描原文**

```text
$ { git diff --name-only; git ls-files --others --exclude-standard; } | sort -u > /tmp/qa-web-changed-files.txt
$ wc -l /tmp/qa-web-changed-files.txt
37 /tmp/qa-web-changed-files.txt
$ # 对存在文件逐个 grep -nE 'AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----|ghp_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9]{20,}|xox[baprs]-'
NO_SECRET_MATCHES_IN_CHANGED_FILES (37 paths)
$ git ls-files .env .env.local .env.example
.env.example
$ git diff --stat -- package.json pnpm-lock.yaml apps/web/package.json apps/api/package.json packages/schema/package.json
(无输出)
```

**候选 e2e 原文（mock API，补充）**

```text
$ pnpm --filter @examgraph/web exec playwright test e2e/web02-web04.spec.ts
[WebServer] $ vite "--host" "127.0.0.1" "--port" "4273" "--strictPort"

Running 3 tests using 1 worker

  ✓  1 e2e\web02-web04.spec.ts:9:1 › WEB-02 AC1/AC2：拒绝隐私告知无请求；确认后授权落 settings，2 pptx + 1 pdf 合并为一门课 (1.2s)
  ✓  2 e2e\web02-web04.spec.ts:101:1 › WEB-02 AC3：上传 .ppt 旧格式给出「请另存为 .pptx」可读错误且不发起上传 (457ms)
  ✓  3 e2e\web02-web04.spec.ts:116:1 › WEB-04 AC1–AC3：目标分联动 p′/margin、预算下限校验、保存后刷新仍在 (896ms)

  3 passed (6.5s)
```

**定向 Web 单测原文（补充）**

```text
$ pnpm --filter @examgraph/web exec vitest run src/views/CourseNew.test.ts src/views/Setup.test.ts src/lib/uploads.test.ts
 RUN  v5.1.2 H:/ExamGraph/apps/web


 Test Files  3 passed (3)
      Tests  17 passed (17)
   Start at  15:17:21
   Duration  1.42s (environment 80%, import 10%, tests 7%, transform 2%, worker 1%)
```

**全量 verify 原文**

执行命令：`EXAMGRAPH_TEST_DATABASE_URL=postgresql://examgraph:examgraph_dev@localhost:15432/examgraph EXAMGRAPH_PG_TEST=1 pnpm verify`；命令自身输出如下（退出码 0）：

```text
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
Scope: 9 of 10 workspace projects
packages/schema typecheck$ tsc --noEmit -p tsconfig.json
packages/schema typecheck: Done
packages/db typecheck$ tsc --noEmit -p tsconfig.json
apps/web typecheck$ vue-tsc --noEmit -p tsconfig.json
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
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
packages/schema test:       Tests  85 passed (85)
packages/schema test:    Start at  15:08:53
packages/schema test:    Duration  401ms (import 64%, tests 18%, transform 16%, worker 3%)
packages/schema test: Done
apps/web test$ vitest run
packages/db test$ vitest run
packages/docparse test$ vitest run
packages/engine test$ vitest run
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/packages/engine
packages/db test:  RUN  v5.1.2 H:/ExamGraph/packages/db
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/packages/docparse
apps/web test:  RUN  v5.1.2 H:/ExamGraph/apps/web
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/docparse test:    Start at  15:08:54
packages/docparse test:    Duration  1.60s (tests 49%, import 37%, worker 7%, transform 7%)
packages/docparse test: Done
packages/media test$ vitest run
packages/db test:  Test Files  1 passed | 1 skipped (2)
packages/db test:       Tests  38 passed | 6 skipped (44)
packages/db test:    Start at  15:08:54
packages/db test:    Duration  1.67s (import 96%, transform 2%, worker 1%, tests 1%)
packages/db test: Done
packages/media test:  RUN  v5.1.2 H:/ExamGraph/packages/media
packages/media test:  Test Files  4 passed (4)
packages/media test:       Tests  35 passed (35)
packages/media test:    Start at  15:08:56
packages/media test:    Duration  492ms (import 69%, tests 15%, transform 12%, worker 3%)
packages/media test: Done
apps/web test:  Test Files  10 passed (10)
apps/web test:       Tests  62 passed (62)
apps/web test:    Start at  15:08:54
apps/web test:    Duration  4.01s (environment 91%, import 5%, tests 2%, transform 1%)
apps/web test: Done
packages/engine test:  Test Files  14 passed (14)
packages/engine test:       Tests  207 passed (207)
packages/engine test:    Start at  15:08:54
packages/engine test:    Duration  46.25s (tests 94%, import 4%, transform 1%, worker 1%)
packages/engine test: Done
packages/agent test$ vitest run
packages/eval test$ vitest run
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/packages/agent
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/packages/eval
packages/agent test:  Test Files  13 passed (13)
packages/agent test:       Tests  101 passed (101)
packages/agent test:    Start at  15:09:40
packages/agent test:    Duration  3.87s (import 51%, tests 38%, transform 10%, worker 1%)
packages/agent test: Done
packages/eval test:  Test Files  6 passed (6)
packages/eval test:       Tests  32 passed (32)
packages/eval test:    Start at  15:09:40
packages/eval test:    Duration  3.96s (tests 68%, import 24%, transform 6%, worker 1%)
packages/eval test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/apps/api
apps/api test: {"level":30,"time":1797577787058,"pid":26384,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1797577787062,"pid":26384,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":3.633299999999963,"msg":"request completed"}
apps/api test:  Test Files  18 passed (18)
apps/api test:       Tests  99 passed (99)
apps/api test:    Start at  15:09:45
apps/api test:    Duration  9.55s (tests 66%, import 29%, transform 4%, worker 1%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph


 Test Files  14 passed (14)
      Tests  115 passed (115)
   Start at  15:09:55
   Duration  8.51s (tests 83%, transform 11%, import 6%)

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
.tmp/strict-dAdEY6/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-dAdEY6/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-dAdEY6/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-dAdEY6/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
```

命令退出码：0（终端输出 `EXIT_CODE=0`）。

**schema 导出与检查原文**

```text
$ pnpm schema:export
$ tsx scripts/export-json-schema.ts
== 导出 JSON Schema ==

  BBox                   422 B
  DocBlock               3238 B
  DocDiagnostic          445 B
  DocPage                5441 B
  Evidence               539 B
  Chapter                472 B
  KnowledgeNode          4004 B
  KnowledgeEdge          1573 B
  ExamQuestion           1392 B
  ScopeSignal            988 B
  HomeworkItem           476 B
  CourseGraph            14110 B
  LectureSection         1225 B
  Lecture                4362 B
  DiagramNode            606 B
  DiagramEdge            655 B
  DiagramSpec            4845 B
  AudioSegment           518 B
  AudioAsset             1515 B
  VoiceProfile           694 B
  EdgeEdit               1248 B
  UserEdits              4787 B
  UserStudyState         10268 B
  LearningEvent          1085 B
  PlanParams             1802 B
  ExplainCard            1595 B
  PlanTask               3565 B
  ConfusionFactors       862 B
  PlanDesign             3345 B
  Plan                   12861 B
  QuizItem               2491 B
  QuizItemValidated      2503 B

已导出 32 个 schema 到 packages/schema/schemas/
EXPORT_EXIT=0
SCHEMA_FILES_UNCHANGED

$ pnpm schema:check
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
CHECK_EXIT=0
```

## 八、规格疑问（可选）

无。WEB-02 的 AC1–AC4 与 `examgraph.md` §6.1、§7.1、§8.1、§8.2 及 `docs/handoff.md` 2026-12-18 负责人裁决（WEB-02 课程详情署名延期）一致；本轮未发现需修改规格或验收项的问题。

## 九、结论摘要（不超过 5 行）

WEB-02 round 1 总判定 **PASS**：AC1–AC4 全部 PASS，且同基线 `pnpm verify` 退出 0、32 份 JSON Schema 一致、公开契约/无密钥/ADR-3 边界全过。独立真实栈证据确认 2 PPTX + 1 PDF 合并入库为一门课、告知与许可拒绝无请求/确认带授权、.ppt 可读错误含「请另存为 .pptx」、200 MB 精确受理与 +1 字节明确拒绝均成立。未发现影响 WEB-04 或其他 feature 的缺陷；建议父 Agent 按模板 §4.1 归档并更新 INDEX 与 feature_list。
