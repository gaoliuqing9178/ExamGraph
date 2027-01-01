# 开发日报 · WEB-02 · 2026-12-18

## 完成

- 交付 `apps/web/src/views/CourseNew.vue` 与 `apps/web/src/components/UploadDropzone.vue`：课程名、许可确认、可选真题/范围/作业文本；拖拽与选择器支持 PPTX/PDF 多文件混合上传，逐文件进度条（XHR upload progress）与失败重试；`POST /api/v1/courses` 携带 `{name, licenseAck: true}`，随后逐个上传文档并调用 `/ingest` 进入导入进度页。
- 交付 `apps/web/src/settings.ts` 与隐私告知弹窗：首次上传前按账号（subject）弹出告知，拒绝时不发任何请求，确认并勾选后写 `localStorage` settings（`examgraph.settings.v1`：`privacyAck`/`privacyAckAt`/`privacyAckSubject`/`privacyAckVersion`/`subject`），同账号后续不再弹出，新账号重新告知。
- 交付 `apps/web/src/lib/uploads.ts` 预检：`.ppt` 旧格式给出含「请另存为 .pptx」的可读错误；单文件上限与 API-01 同口径 `200 * 1024 * 1024` 字节（恰好 200 MB 受理，多一字节拒绝并提示）；不支持的类型明确报错。
- 扩展 `apps/web/src/api/client.ts`（Bearer subject、课程列表/创建、ingest、XHR 上传、state 读写与统一错误体解析）、`errors.ts`、`sse.ts`（SSE 携带鉴权头）；`apps/web/src/views/HomeView.vue` 渲染课程卡片状态与进度环、新建课程入口及空态/错误态。
- 更新路由以使用 `CourseNew.vue`（删除占位 `NewCourseView.vue`）；扩展 Playwright e2e mock 服务并补充 `apps/web/e2e/web02-web04.spec.ts`；因 Windows 本地动态端口排除范围覆盖 5102–5801，e2e 与 mock 改用 `4273/4274`，Vite 代理支持 `VITE_API_PROXY` 指向真实 API。
- 新增/扩展测试：`apps/web/src/{settings,lib/uploads,api/client}.test.ts`、`components/UploadDropzone.test.ts`、`views/CourseNew.test.ts`、`views/HomeView.test.ts`，以及 `apps/web/e2e/web02-web04.spec.ts`。

## 独立验收

- 报告：[qa_reports/WEB-02-round1.md](../qa_reports/WEB-02-round1.md)，round 1 总判定 **PASS**，AC1–AC4 全 PASS。
- **AC1**：真实 Chromium → Vite → Fastify → Postgres 上传 2 个真实 PPTX + 1 个真实 PDF，界面 3 项（pptx/pptx/pdf），跳转 `/c/:id/import/:jobId`；`public.courses` 1 行、`public.documents` 3 行且同一 `course_id`。
- **AC2**：新账号首次上传前弹出告知，文案包含「文字与部分图片」「不用于训练」「仅你可见」「可随时删除」；取消时请求 0、DB 0 行；确认前按钮禁用、勾选后启用；确认后 `POST /api/v1/courses` 体含 `licenseAck:true` 与 Bearer subject，3 次上传请求，`localStorage` 写入 `privacyAck:true`。
- **AC3**：上传 `.ppt` 后 toast 与文件错误区显示「不支持 .ppt 旧格式（legacy.ppt），请另存为 .pptx 后再上传」，无课程/上传请求。
- **AC4**：前端 `MAX_UPLOAD_BYTES` 与 API `MAX_FILE_BYTES` 均为 209715200；浏览器恰好 200 MB 受理、200 MB+1 拒绝并提示；真实 API 恰好 200 MB 返回 202 且落盘 209715200 B，+1 字节返回 413 `PAYLOAD_TOO_LARGE`（`details.limitBytes=209715200`）且 DB 文档数不变。
- **附加检查**：同基线 `EXAMGRAPH_TEST_DATABASE_URL=postgresql://examgraph:examgraph_dev@localhost:15432/examgraph EXAMGRAPH_PG_TEST=1 pnpm verify` 退出 0（lint/typecheck/test、边界 88 文件 0 违规、strict 正反例；apps/api 18 文件 99 测试含 PG 集成、根 14 文件 115 测试）；`pnpm schema:export && pnpm schema:check` 32/32 一致；公开契约未破坏；密钥扫描 37 路径 0 命中；候选 Playwright e2e 3 passed、定向 Web 单测 17 passed。
- 开发方在候选基线另跑全量 `pnpm verify`（含 PG 集成）退出 0，Playwright e2e 6 passed（含 WEB-01 回归）；14 个守卫变异全部被拦截（日志在 `.tmp/workflow/web02-web04/mutation-*.log`）。

## 关键决策

- **隐私与许可分离**：`licenseAck:true` 通过 `POST /courses` 请求体提交；外发告知授权写本地 settings，并按账号 subject 隔离（新账号重新告知）。subject 首次由浏览器生成并持久化，业务请求统一带 `Authorization: Bearer <subject>`。
- **上传实现**：使用 XHR 获取真实上传进度，失败保留文件行并支持单文件重试；部分失败不启动 ingest，全部成功后统一携带非空 `examsText/scopeText/homeworkText` 调用 ingest。
- **文件边界**：客户端在选文件时拦截 `.ppt` 与超限文件，边界口径与 API-01 完全一致；`200 MB` 是包含边界（`>` 才拒绝）。
- **课程卡片进度环**：API-01 列表契约只返回状态，按状态映射进度环（解析中 50%、已就绪 100%、失败 0%），并保留 `data-status`/`data-progress`/ARIA 进度属性。
- **预置课许可署名**：按 2026-12-18 负责人裁决，本轮不新增课程详情页，署名留待预置课批次或后续 API 扩展，不影响 AC1–AC4。
- **环境**：Windows 端口排除范围覆盖原 5173/5174，e2e 改用 4273/4274；`VITE_API_PROXY` 可让 Vite 代理指向真实 API；`EXAMGRAPH_TEST_DATABASE_URL` 可覆盖集成测试连接串（不导出全局 `DATABASE_URL`）。

## 遗留问题

- 「课程详情展示预置课许可署名」按负责人裁决留待预置课批次/后续 API 扩展；当前 `GET /api/v1/courses` 无许可元数据字段。
- 非阻塞：Windows 本机需注意动态端口排除范围，相关开发端口/连接串配置见 `docs/handoff.md` §十一 2026-12-18 裁决。

## 下一步

本轮 `WEB-02`、`WEB-04` 均已归档。`pnpm workflow:context` 后续候选为 `WEB-03`（T7，待核 D7）、`WEB-05`（T7）、`AGENT-08`（T8，待核 D8/D10）、`API-04`（T11，待核 D6），待负责人确认范围。
