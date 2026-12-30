# 隐私说明与第三方供应商清单

> 对应规格：`examgraph.md` §8.2、§8.3 及决策 D6（2026-12-24 / 2026-12-25）。

## 1. 数据隔离与最小化外发

- **默认私有与 RLS 隔离**：所有业务查询经 `withUserContext` 切换 `examgraph_app`（`NOBYPASSRLS`）并绑定 `app.user_id`，数据库层面启用行级安全（RLS）强制账号隔离；跨账号访问统一返回 `404`（不泄露资源存在性）。
- **原始文件不出服务端存储**：上传的 PPTX / PDF / 图片仅保存于私有对象存储（本地为 SILO），仅抽取出的纯文本与必要图片片段会发送至已准入的模型供应商；预置课程包在构建期生成，运行期不调用外部模型。
- **首次上传告知**：上传前弹出隐私告知并记录账号级确认（`examgraph.settings.v1` 按 `subject` 隔离），正文：「解析需要把课件中的文字与部分图片发送至 AI 服务（不用于训练）；你的课件仅你可见，可随时删除。」
- **日志脱敏**：`apps/api` 使用 pino `redact` 屏蔽 `authorization`、`cookie`、`examsText`、`scopeText`、`homeworkText`、`stem`、`answer`、`explanation`、`rawText`、`reason` 等字段，严禁输出课件原文、真题文本或用户输入。

## 2. 第三方供应商清单

| 供应商 | 用途与当前接入模型 | 发送内容 | 当前状态 |
| --- | --- | --- | --- |
| **阿里云 DashScope**（兼容端点） | 知识抽取、关系/映射生成、讲义生成与图片图注（历史/备选如 `qwen3.8-flash`、`qwen3-vl-plus`） | 抽取后的纯文本片段及必要图片（不含原始课件文件） | 已接入；须遵守零数据留存/不用于训练条款 |
| **DeepSeek**（兼容端点 `https://api.deepseek.com`） | 当前默认 LLM 路由（`deepseek-flash`）：章节切分、节点/关系推理、讲义与题库生成 | 抽取后的纯文本片段（不含原始课件文件） | 开发/验收环境已接入；**公开上线前须复核其零数据留存/不用于训练条款** |
| **火山引擎方舟 Ark** | 语音合成与逐字时间戳（`doubao-seed-audio-1-5-261128`，`https://ark.cn-beijing.volces.com/api/v3/contents/generations`） | 派生自讲义的纯文本口播稿与音色描述 | 已接入（`zh-female-warm` 默认、`zh-female-calm` 备选） |
| **Azure Speech** | 备选神经语音合成（规格 §5.8） | — | **延后未接入**（当前界面仅展示已验证的火山引擎音色） |

> 注：外部 API 密钥仅通过环境变量（本地 `.env.local`，已 gitignore）注入，严禁入库或写入前端构建产物。

## 3. 导出、软删、24h 硬删与共享音频保护（D6）

- **全量导出（`GET /api/v1/export`）**：仅导出当前账号未删除的课程（含 `manifest.json` 逐文件 SHA-256、JSON 事实源、原始课件、已就绪音频与图表 SVG），响应头为 `cache-control: private, no-store`。
- **课程删除（`DELETE /api/v1/courses/:id`）**：
  1. 立即写入 `api.course_deletions` 软删墓碑并取消在途任务，配合 `RESTRICTIVE` RLS 策略 `courses_not_deleted` 与签名 URL / SSE 守卫，在请求返回 `204` 前即刻撤销本人与他方的全部访问。
  2. 立即触发异步物理清理，并由生产周期调度器 `startDeletionSweepScheduler` 扫描所有到期（24 小时，`HARD_DELETE_WINDOW_MS`）或 `failed` 的墓碑进行重试，确保 24 小时内物理清除数据库行及课程私有对象存储文件。
  3. **共享音频引用计数 GC**：全局音频缓存（`api.audio_blobs`）与私有节点绑定（`api.node_audio_assets`）解耦。删除时以 `pg_advisory_xact_lock('audio_gc:' || hash)` 检查 `api.node_audio_assets` 与 `public.audio_assets` 剩余引用，**仅在引用归零时**才删除物理对象（含遗留 `candidate_audio_keys`）与 `api.audio_blobs` 行；他课仍引用的共享音频予以保留。
- **账号注销（`DELETE /api/v1/account`）**：软删 `public.users.deleted_at`、写入 `api.user_deletions` 并联动软删名下全部课程；常规路由即刻返回 `401`。

## 4. 删除核验与墓碑 / 凭据保留周期说明（D6 遗留补齐）

- **课程删除核验（`GET /api/v1/courses/:id/deletion-verify`）**：要求常规登录鉴权并按 `user_id` 校验归属。返回墓碑状态（`active` / `pending` / `purged` / `failed`）、`requestedAt`、`purgeAfter`（软删后 24 小时）、`purgedAt`、`allClear`、`residuals`（22 类表与对象残留计数，期望全为 `0`）以及 `sharedAudioPreserved`。
- **账号注销核验（`GET /api/v1/account/deletion-verify`）**：唯一配置 `allowDeletedUser: true` 的路由，仅允许已软删/已注销本人凭据读取全账号残留计数，且不会重建 `public.users` 行。
- **凭据有效期现状与生产强化口径**：
  - 当前本地/受控部署使用 `Authorization: Bearer <subject>`（无独立 JWT `exp` 字段）。在未启用带过期时间的签名会话前，已注销账号凭据**仅**被放行于 `GET /api/v1/account/deletion-verify`，其余全部 `/api/v1/*` 路由均立即返回 `401`。
  - 接入正式 JWT / OAuth 会话后，注销核验凭据应设置明确有效期（建议 ≤ 7 天），过期后不再放行读取墓碑。
- **墓碑保留周期现状与生产强化口径**：
  - `api.course_deletions` 与 `api.user_deletions` 仅保存 ID、时间戳、状态、错误码及待清理键清单（`candidate_audio_hashes` / `candidate_audio_keys` / `scoped_object_keys`），**不含课件正文、真题文本、讲义或音频内容**。
  - 当前实现为支持幂等审计与随时复验 `allClear`，默认永久保留最小墓碑元数据；生产上线前可按合规周期（如 `purged_at` 满 30 天后）定期归档或清除已完成（`status = 'purged'`）的墓碑行与键清单。
