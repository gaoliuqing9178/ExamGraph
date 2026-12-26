# ExamGraph 开发交接文档（Handoff）

> 最后更新：2026-12-26 / WEB-13（round 2 独立验收 PASS）归档；此前 AGENT-09、WEB-12/WEB-16、MEDIA-03、API-04、GATE-02 round 4 与 AGENT-08 round 4、WEB-15、WEB-08/09、WEB-07、API-02、WEB-11、MEDIA-02、WEB-14、WEB-10、WEB-06、WEB-02/03/04/05、ENGINE-11、AGENT-03/04/05/06/07、API-01/API-03、MEDIA-01/04、WEB-01、TRACK-02 已归档；开源复用选型与实测见[upstream-reuse.md](upstream-reuse.md)，已裁决设计决策见[第五节](#五已裁决的设计决策不要重新讨论)，跨项口径与待裁决冲突（D4–D11）见[第十一节](#十一规格与清单的冲突)
> 面向：接手继续开发的 Agent 或工程师
>
> **先读 [`../AGENTS.md`](../AGENTS.md)** —— 那是文档地图与不可违背的工作契约。
> 本文集中记录当前进度、完整脚本与环境、踩坑经验、已裁决设计决策、测试现状及待裁决事项。产品契约以 `examgraph.md` 为准。

## 一、当前状态

> 下表是交付快照。新会话先用 `pnpm workflow:context` 从清单重算候选，只核对本节近期限制与相关 QA 行；[工作流用法](workflow-optimization.md)。

截至 **2026-12-26**，全量 69 个 feature 已交付 **62 项**（`feature_list.json` 中 62 项 `done`、0 项 `review`、7 项 `todo`；**`WEB-13` 已完成归档**，`GATE-01` round 1 FAIL 后继续攻关 S2→S3→S4）：

| feature | day | 状态 | commit |
|---|---|---|---|
| INFRA-01 | T1 | ✅ done（子代理 round 2 全 PASS，八工作区 + strict/边界机器检查） | `2991a97` + `28fffb9` + `a065333` |
| INFRA-02 | T1 | ✅ done（子代理 round 2 全 PASS，三服务 healthy + 两份不同样本字形验收） | `0ebb49e` + `1541180` |
| SCHEMA-01 | T1 | ✅ done（子代理 round 2 全 PASS，32 个 schema） | `738719f` + `7f9786e` |
| DB-01 | T1 | ✅ done（子代理 round 1 全 PASS + 滚动分区维护） | `982d301` + `52c71c8` |
| TRACK-01 | T1 | ✅ done（子代理 round 2 全 PASS，κ = 0.8980） | `d9f4521` + `52c71c8` |
| PARSE-01 | T2 | ✅ done（round 3 独立实测通过，负责人特批归档） | `0db4982` + `05fbe87` |
| PARSE-02 | T2 | ✅ done（子代理 round 2 全 PASS） | `f6716ff` |
| PARSE-03 | T2 | ✅ done（子代理 round 2 全 PASS，208 页 P/R=1.0000） | `c6efb51` |
| PARSE-04 | T2 | ✅ done（round 2 PASS；D2 后 round 4 负责人特批归档） | `acdc117` + `4801a73` |
| PARSE-05 | T2 | ✅ done（子代理 round 1 全 PASS，41 个 OMML 100% 召回 + KaTeX 测试渲染） | `92ea6f3` + `6934558` |
| PARSE-06 | T3 | ✅ done（子代理 round 2 全 PASS，桶内 x 升序） | `c7b042d` + `a412e3d` |
| PARSE-07 | T3 | ✅ done（子代理 round 2 全 PASS，1709 块全在 `[0,1]`） | `5e6e698` + `a412e3d` |
| PARSE-08 | T3 | ✅ done（子代理 round 2 全 PASS，8 份授权 PPTX 渲染 + Postgres 跨进程单并发锁 + 90 s 超时清理） | `7670975` + `68194dd` |
| PARSE-09 | T3 | ✅ done（子代理 round 2 全 PASS，§5.3 五类失败与降级 + 逐页 `partial` 诊断 + 415/422 映射） | `234b4fd` |
| PARSE-10 | T3 | ✅ done（子代理 round 4 全 PASS，12 幅解剖图 `qwen3-vl-plus` 实测 100% + 120 上限加固） | `0b32d32` + `6934558` |
| PARSE-11 | T4 | ✅ done（子代理 round 2 全 PASS，8 门 478 页 0 失败 + 4 类畸形回归 + `parse-matrix.json` + CI `test-parsers`） | `c142553` |
| ENGINE-01 | T4 | ✅ done（子代理 round 1 全 PASS；task 6 归属 API-01/WEB-11） | `d2ea2b9` |
| ENGINE-02 | T4 | ✅ done（子代理 round 1 全 PASS；闭包比率贪心 + 1-swap + D8 三项口径落地） | `cf7202c` |
| ENGINE-08 | T5 | ✅ done（子代理 round 1 全 PASS；微测/插值/硬先修上限/四种更新路径） | `d4e2ace` |
| ENGINE-09 | T5 | ✅ done（子代理 round 1 全 PASS；单选/判断/数值容差纯计算判分） | `261c4bf` |
| ENGINE-03 | T4 | ✅ done（子代理 round 1 AC1–AC4 全 PASS；拓扑装箱、40%/60% 分段与原子任务派生会话） | `4998147` |
| ENGINE-04 | T4 | ✅ done（子代理 round 1 AC1–AC4 全 PASS；保底闭包与主线/冲刺/暂缓） | `df64e81` |
| ENGINE-07 | T5 | ✅ done（子代理 round 1 AC1–AC4 全 PASS；四路权重融合与总学习耗时） | `8cc3c85` |
| ENGINE-05 | T4 | ✅ done（子代理 round 1 AC1–AC3 全 PASS；500 组六项强制不变量零违例，I5 按裁决诊断） | `aba3f2b` |
| ENGINE-10 | T5 | ✅ done（子代理 round 1 AC1–AC6 全 PASS；评分/推荐/图表预算/生成队列） | `1ff504d` |
| ENGINE-06 | T5 | ✅ done（子代理 round 1 AC1–AC4 全 PASS；27 工况真实双基准与 CI 门禁） | `af229c7` |
| MEDIA-04 | T10 | ✅ done（子代理 round 1 AC1–AC4 全 PASS；五 kind 黑盒复验 + D9 compare/sequence 口径） | `待提交` |
| WEB-01 | T7 | ✅ done（子代理 round 1 AC1–AC3 全 PASS；11 路由 / SSE 断网重连 / 统一 toast） | `待提交` |
| TRACK-02 | T5 | ✅ done（子代理 round 3 AC1–AC5 全 PASS；主金标 8 章 178 页、κ=0.890/独立 0.869、50 题映射） | `待提交` |
| ENGINE-11 | T5 | ✅ done（子代理 round 1 AC1–AC3 全 PASS；10 进程同种子哈希唯一、120 节点 40 次 118.6–163.6 ms、主金标 50 节点 27/13/10） | `71cfc30` |
| AGENT-03 | T6 | ✅ done（子代理 round 1 AC1–AC4 全 PASS；真实主金标 178 页 11 章 60 节点、页幅+标题贪心配对后 `eval:f1` F1=0.8000、60 节点 690 块引用全有效） | `75b2631` |
| MEDIA-01 | T10 | ✅ done（子代理 round 1 AC1–AC4 全 PASS；仅验火山引擎，真实合成 mp3+逐字时间戳、200 汉字可解码覆盖、mock 500 切备、400 ms break 停顿单列） | `f7dbd22` |
| AGENT-04 | T6 | ✅ done（子代理 round 1 AC1–AC4 全 PASS；真实 `qwen3.8-flash` hard F1=0.6667（重跑 0.6897）≥0.65、55 边 why/证据缺失 0、跨章/章内 promptTokens 29.09%、主金标孤立 `n-ecmp` 诊断一致且孤立率 2%<15%） | `2ae6410` |
| AGENT-05 | T6 | ✅ done（子代理 round 1 AC1–AC5 全 PASS；20 组样本仅 hard∪soft 全 DAG、soft 先于 hard 剪边、降级 related 增量=剪边数、近重复双条件、同文档空页回退降权、无据待补不发布；新增单测 30、19 变异全拦截） | `eab9264` |
| AGENT-06 | T6 | ✅ done（子代理 round 1 AC1–AC4 全 PASS；随机 50 题 share 和最大偏差 1.11e-16、真实 qwen3.8-flash 金标 50 题 Top-3=1.0/Top-1=0.98、仅课件跳过且 low、肯定 A 保留且明确否定 B 排除；同基线 `pnpm verify` 退出 0） | `b7b6045` |
| AGENT-07 | T6 | ✅ done（子代理 round 1 AC1–AC4 全 PASS；S7 产出通过 schema 且权重和≈100、首调或中途熔断均停调模型并用大纲兜底带 `TOKEN_BUDGET_EXCEEDED` 告警、无节点/全待补不发布图；S12 仅清 `tmp/jobs/<jobId>/`、清理后发唯一 `done`、账本排除缓存命中并计入重试，Token/字符精确对账；同基线 `pnpm verify` 退出 0、17 变异全拦截） | `a80f13a` |
| API-01 | T6 | ✅ done（子代理 round 1 AC1–AC6 全 PASS；Bearer 身份与课程列表、api schema 完整载荷与 21 表 RLS、multipart 上传/签名 PDF URL、ingest 与 SSE 游标重放 + 真实 15s 心跳、限流/月配额/统一错误体、quiz 投影/容差判分/状态读回；同基线 `EXAMGRAPH_PG_TEST=1 pnpm verify` 退出 0、32 schema 一致、24 变异全拦截） | `0f276cd` |
| API-03 | T8 | ✅ done（子代理 round 1 AC1–AC4 全 PASS；`/plan` 计算含二次判定与资产快照、显式/隐式锁定与已完成排除、反馈持久化/清除、dry-run 改边/叠加/成环 400 且 10 类存储零副作用、同输入含新实例响应哈希一致、`plans` 每用户每课程保留最近 20 份；2026-12-22 增补可选 `addMisunderstood` 与 `addSelfcheckFailed` 增量去重并经独立复验 PASS） | `4ee5daa` + `45e0a94` + `038f3da` |
| WEB-02 | T7 | ✅ done（子代理 round 1 AC1–AC4 全 PASS；真实浏览器→Fastify→Postgres 2 pptx+1 pdf 合并为 1 课程 3 文档、隐私告知拒绝零请求/确认写 settings 并带 licenseAck、.ppt toast「请另存为 .pptx」、200 MB 精确边界前后端均通过；同基线 `EXAMGRAPH_TEST_DATABASE_URL=... EXAMGRAPH_PG_TEST=1 pnpm verify` 退出 0、32 schema 一致、14 变异全拦截） | `fc1e791` |
| WEB-04 | T7 | ✅ done（子代理 round 1 AC1–AC3 全 PASS；预算 20/29 拒绝并提示且保存禁用/30 通过、三档 (0.70,5)/(0.85,0)/(0.92,0)、保存含 examDate/scopeText 落库刷新保持；同基线全量 verify 退出 0、32 schema 一致） | `1088550` |
| WEB-03 | T7 | ✅ done（子代理 round 1 AC1–AC3 全 PASS；近重复节点预览按 ID 去重并 `done` 后对齐最终 graph、清内存刷新从 seq 0 全量重放与保留页面 `Last-Event-ID` 断线续跑、checkpoint/done 固定用量与百分比、失败重试；同基线 `EXAMGRAPH_TEST_DATABASE_URL=... EXAMGRAPH_PG_TEST=1 pnpm verify` 退出 0、32 schema 一致、20 变异全拦截） | `d3658da` |
| WEB-05 | T7 | ✅ done（AC2/AC3 独立验收 round 1/2 全 PASS；AC1 机器部分与人工计时记录在 round 1/2 判 FAIL 后由负责人 2026-12-18 人工核验特批 PASS 归档；微测 3 章 9 题一次一屏/进度/计时/服务端 `/grade`/ENGINE-08 初始化、手动红黄绿 `source='manual'` 0.15/0.55/0.90、答前投影无敏感字段；同基线 `pnpm verify` 退出 0、32 schema 一致） | `65e82bd` |
| AGENT-08 | T8 | ✅ done（round 1 AC6 FAIL 修复后 round 2 PASS；2026-12-23 因中文讲义、可选字段 `null`/`""`、公式清洗与降级均衡修复触发回归：round 3 AC4 FAIL，round 4 AC1–AC6 全 PASS，`50/50` 含中文、`meanSourceCoverage=0.8937`、`totalRealShort=0`） | `24fd56e` + `b2d3286` |
| WEB-06 | T8 | ✅ done（round 1 AC1–AC4 全 PASS；按天任务流与学习会话、预计分差距条/不可达快捷入口、modes[0] 徽章、完成写入与 1 秒内重排横幅、音频未就绪灰点与学习路由；真实 Fastify+Postgres 下完成重算 128 ms） | `f6f5d61` |
| MEDIA-02 | T10 | ✅ done（round 1/2 因真实例题公式口语误读 FAIL，逐轮修复后 round 3 AC1–AC5 全 PASS；确定性口播稿、Markdown 清洗、公式口语规则与 400ms 停顿；`packages/media/src/script.ts`） | `b8ad2a4` |
| WEB-14 | T11 | ✅ done（round 1 AC1–AC3 全 PASS；三档 Tab/理由/置信度/风险、dry-run 纳入预览与实际一致、取消零写入、暂缓原因映射；`apps/web/src/views/TierList.vue`） | `880e01b` |
| WEB-10 | T9 | ✅ done（round 1 金标异步 ELK 布局后未 fitView 致节点不可点击 FAIL，修复后 round 2 AC1–AC3 全 PASS；Vue Flow + elkjs、章级 W_C/P_C、上下游高亮、选中态保持；金标 50 节点 50/50 可见可点击） | `f1d4978` |
| API-02 | T8 | ✅ done（round 1 AC1–AC3 全 PASS；讲义非阻塞 `202`/就绪 `200`、重写原子在途去重、主线/权重优先批次队列；2026-12-22 增补 `Last-Modified` 响应头并修复重写测试异步拒绝竞态） | `ea0f091` + `629015c` |
| WEB-11 | T9 | ✅ done（round 1 AC1–AC3 全 PASS；边编辑确认/切硬软/反向/删除 + 新增先修边、`dry-run` 成环拒绝与完整环路径 Toast、基线冲突检查与 1s 内重排；`apps/web/src/components/graph/EdgeEditor.vue`） | `d1734e3` |
| WEB-07 | T9 | ✅ done（round 1 因快速导航 `scrollSaveTimer` 串写、跨会话 `misunderstood` 替换删旧行及限流 429 FAIL；修复并增补 `addMisunderstood` 后 round 2 AC1–AC4 全 PASS；三栏五视图框架、`modes[0]` 默认映射、`NodeProgress.view` 可选持久化、AI 讲解开关与进度恢复；P2 `POST /state` 去重已随 WEB-09 `5e05d21` 闭环） | `174a294` + `5e05d21` |
| WEB-08 | T9 | ✅ done（round 1 因同批 `api02` 异步拒绝竞态 FAIL；修复并统一低覆盖 tab 角标后 round 2 AC1–AC4 全 PASS；`LectureView.vue`、`katex@0.19.1` 渲染与 `speech`、`trust: false` 防 XSS、术语表抽屉、逐段定位原文、`Last-Modified` 来源时间与 `degraded`/低覆盖「以原页为准」提示） | `3d1b2f4` |
| WEB-09 | T9 | ✅ done（round 1 因同批 `api02` 异步拒绝竞态 FAIL；修复并修正 `!isDone` 汇总文案后 round 2 AC1–AC3 全 PASS；`PracticeView.vue` 三题型判分（严格 `{itemId,answer}`）、`clamp(0.7p+0.3a,0,0.95)` 更新保留 `done`、三级 `trustTier`、跳过/失败自检重排与 `addSelfcheckFailed`、L0 开放自检不判分及 `WEB-07` P2 去重） | `5e05d21` |
| WEB-15 | T11 | ✅ done（round 1 AC1–AC4 全 PASS；方案 B `pdfjs-dist@5.4.624`、`EvidenceDrawer.vue` 三 Tab + 透明 SVG bbox 叠加 + 缩放/旋转/DPR + 失配/扫描/无渲染件降级与备注禁框、只读 `GET .../pdf-info` + `variant=render` + `plans.ts` `applyNodeEdits`） | `f1d733e` |
| GATE-02 | T9 | ✅ done（正常档无 §11.2 裁剪；round 1–3 经限流、完成度/重排、画布标题、人工复走及 PDF worker 竞态逐轮修复后，round 4 AC1 及 `EvidenceDrawer`/`WEB-15` 回归实测 PASS、AC2–AC4 沿用 round 3 同基线 PASS；默认 `60/min` 下 24 节点 39 请求 `0×429`） | `720adb9` |
| MEDIA-03 | T10 | ✅ done（round 1/2 AC1/AC3/AC4/AC5 与全量门禁全 PASS；AC2 负责人 2026-12-25 书面特批方案 B 归档，原件 `data/reports/media03-human-listening-2026-12-25.md` 保留未改，勘误见 §十一；D6/D7 分片落库首段可播、帧级拼接 0ms 误差、全局哈希缓存、12 万字预算调度与降级） | `6a31017` |
| API-04 | T11 | ✅ done（round 1/2 因遗留 `public.audio_assets` GC 与非默认 `audio/` 键重试遗留判 FAIL；补 `candidate_audio_keys`、硬删调度器与 `tts.ts` 锁内复核后 round 3 AC1–AC3 与全量门禁全 PASS；全量 zip 导出、软删撤销、24h 硬删调度与共享音频引用 GC） | `c655d2d` |
| WEB-12 | T10 | ✅ done（round 1 因暂停拖动 95% 误报 `audio_end` 与 `AbortError`/滞留 `mediaError` 判 FAIL；修复 `el.played` 合并区间、忽略 `AbortError`、`playing` 清错与自动滚动后 round 2 AC1–AC5 与全量门禁全 PASS；含 `stores/learn.ts` 节点级 404 缓存细化、`@axe-core/playwright@4.14.1` devDep） | `ad9292d` |
| WEB-16 | T11 | ✅ done（round 1 AC1–AC2 与附带边界全 PASS；关闭 AI 讲解仅剩 `原页`/`练习`、已验火山音色展示与诚实试听、导出 ZIP、二次确认删除回 `/` 并双入口核验 `purged`/22 项残留全 `0`/共享音频保留、站内隐私清单与 `docs/privacy.md` D6 补齐） | `392292a` |
| AGENT-09 | T10 | ✅ done（round 1 因 `n-dns.svg` 跨层边标签遮挡 `DNS` FAIL，round 2 因 `n-rip.svg` 同列宽节点误触发绕行穿透 `n3` FAIL，round 3 AC1–AC5 与全量门禁全 PASS；S11 `extractAnchorCandidates` + `elkjs@0.12.2` 布局 + 独立 SVG + §7.1 图表路由/哈希复用/L2 变体≤3/L1 top-12；不改 `packages/schema`） | `02bbcf5` |
| WEB-13 | T10 | ✅ done（round 1 AC1–AC4 PASS 但检出背景拖拽平移失效 P1 与跨课程缓存串图 P2 FAIL，修复并补全交互回归后 round 2 AC1–AC4 及全部核查项 PASS；`layout` 绝对定位 `<2px`、SVG/≥2x PNG 导出、SSE 原地替换、`compare`/`degraded`、D9-4「锚定不适用」、`courseId::nodeId` 隔离；不改 `packages/schema`） | `fc42eb1` |

- **验收与补救**：已完成 feature 的验收报告在 `qa_reports/`（索引见 [`qa_reports/INDEX.md`](../qa_reports/INDEX.md)）。`SCHEMA-01` 已于 2026-12-09 完成独立子代理 round 2 复验并全项 PASS（`qa_reports/SCHEMA-01-round2.md`）。`INFRA-01` / `INFRA-02` 已于 2026-12-10 补派独立子代理：round 1 均 BLOCKED（前者主仓 lint 被其他 agent 的仓内 worktree 阻断，已由 `eslint.config.js` 忽略 `**/.worktrees/**` 解除；后者 Docker daemon 不可达），round 2 两项全项 PASS 并归档（`qa_reports/INFRA-01-round2.md`、`INFRA-02-round2.md`）。TRACK-01 round 2 之后在 `52c71c8` 更换了两门样本，现行 manifest 为 4 PPTX / 4 PDF。D2 的 PARSE-01/04 按负责人特批归档（独立实测通过，但 PARSE-01 round 3 报告草稿证据不完整、PARSE-04 round 4 报告未落盘，历史轮次保留在索引）。`PARSE-09/11` round 1 独立验收检出带演讲者备注畸形页被 `note` 块掩盖的问题，修复后 round 2 均全项 PASS 并归档。
- **本轮引擎验收归档**：`ENGINE-03/04/07/05` round 1 的 15 条 AC 全 PASS，报告见 `qa_reports/ENGINE-*-round1.md`。共同基线为 dev HEAD `bea14a3` 加 19 文件候选，SHA256 `c07b6d21e757f848f6ee2b7aec1bc24460a2d0200ace98463d28bef94b469dad`。验收后仅更新归档文档和完成状态，源码与测试保持验收内容。I5 的 2 对随机非豁免超限和固定 Ê57→50 反例按负责人诊断裁决保留，见本节后方 §十一与 ENGINE-05 报告。
- **本轮 Agent 验收归档**：AGENT-02、AGENT-01 round 2 共 10 条 AC 全 PASS，报告见 `qa_reports/AGENT-02-round2.md`、`AGENT-01-round2.md`。共同候选为 HEAD `14bde5c` 加 24 文件，清单 SHA256 `da522705212b6e174a30ce0f3ce7bced50f3115045efd2ea12a3c119bc9becdf`。round 1 的核验温度、迟到用量与生产构建入口缺陷已修复，失败报告保留。开发方与验收方全量 706 条测试均通过，32 schema 一致、10 个变异被拦截，原生 Node 实际消费四类队列。
- **本轮 MEDIA-04 / WEB-01 验收归档**：两项 round 1 共 7 条 AC 全 PASS，报告见 `qa_reports/MEDIA-04-round1.md`、`WEB-01-round1.md`。共同基线为 dev HEAD `b738b27` 加 42 文件候选；开发方与验收方全量 `pnpm verify` 均退出码 0（746 通过 / 13 跳过、32 份 schema 一致、边界 86 文件 0 违规），WEB-01 的 3 条 Playwright e2e 全过。非阻塞口径：`state` 是否禁止多节点环、`timeOrder` 提供但不完整时算违规还是 unresolved，留待负责人确认。
- **本轮 TRACK-02 验收归档**：round 1 判 FAIL（AC5 与 κ 命令幂等性），round 2 判 FAIL（AC3 映射评测样本不足、AC5 Round 1 凭据缺口），修复后 round 3 AC1–AC5 全 PASS，报告见 `qa_reports/TRACK-02-round3.md`（历史 round 1/2 报告保留）。主金标 8 章 178 页 PPTX/PDF 逐页等价、50 节点 59 边 hard∪soft DAG、QuizItem 50 逐节点覆盖、ExamQuestion/映射评测样本 50 道不同题（`examId: mock-2026`）、Round 3 κ=0.890（排除 7 个提前暴露对后 33 对 κ=0.869）、59 条边 46+13 全可追溯。负责人 2026-12-14 裁决：AC3 补 20 道团队自编模拟题至 50 道；AC5 特批接受 Round 1 凭据现状并如实记录遗留（Round 1 缺独立声明、B 曾查看 Round 1 A 文件）。同基线 `pnpm verify` 六阶段退出 0、32 份 schema 一致。非阻塞观察（可选后续整理）：`annotation/README.md` 可补 handoff 遗留链接；`track02-mapping-eval.json` / `track02-exam-round3-additions.json` 的 `authorization` 相对路径可改为可解析路径；`track02-exam-questions-b.csv` 首列表头 `examId` 实为题目 ID；备份小课仍无源课件/license。
- **本轮 ENGINE-11 / AGENT-03 / MEDIA-01 验收归档**：round 1 共 11 条 AC 全 PASS，报告见 `qa_reports/ENGINE-11-round1.md`、`AGENT-03-round1.md`、`MEDIA-01-round1.md`。共同基线为 dev HEAD `c49f1a2` 加候选变更；开发方与验收方全量 `pnpm verify` 均退出 0（13 条 DB/API 集成测试按既有环境门控跳过），`pnpm schema:check` 32/32 一致，ADR-3 边界 88 文件 0 违规。关键实测：ENGINE-11 跨 10 进程同种子结果哈希唯一、120 节点 40 次抽样 118.6–163.6 ms、主金标 50 节点 27/13/10；AGENT-03 真实主金标 178 页 11 章产出 60 节点，页幅+标题贪心配对后 `eval:f1` F1=0.8000（tp44/fp16/fn6），60 节点 690 个块引用 0 无效；MEDIA-01 真实合成 mp3+逐字时间戳，200 汉字中文段 43.24 s 可解码覆盖，mock 500 切备标注来源，400 ms `<break>` 段间停顿单列 800 ms（模型自然语言时间轴非严格 SSML，若需严格容差须负责人另定阈值）。本轮变异测试共 28 个（ENGINE-11 6、AGENT-03 与配对 12、MEDIA-01 10；初版 3 个存活已补守卫/测试后全部拦截）。
- **本轮 AGENT-04 验收归档**：round 1 AC1–AC4 全 PASS，报告见 `qa_reports/AGENT-04-round1.md`。共同基线为 dev HEAD `7208de2` 加候选变更；开发方与验收方全量 `pnpm verify` 均退出 0，`pnpm schema:check` 32/32 一致，ADR-3 边界 88 文件 0 违规。关键实测：真实 `qwen3.8-flash` 实跑 hard F1=0.6667（重跑 0.6897，均 ≥0.65）；输出边 why/evidence 缺失 0，证据均绑定 target/source；章内 13291 / 跨章 3866 promptTokens = 29.09% ≤ 60%；主金标孤立节点 `n-ecmp` 与诊断集合一致、孤立率 2% < 15%，人为孤立正例命中。16 个 S4 变异全部拦截。非阻塞观察：真实 LLM 输出存在随机性（两次运行边数 55/64、hard F1 0.6667/0.6897，run1 距阈值余量仅 0.0167），后续更换模型或提示词需重跑 AC1–AC4。
- **本轮 AGENT-05 验收归档**：round 1 AC1–AC5 全 PASS，报告见 `qa_reports/AGENT-05-round1.md`。共同基线为 dev HEAD `934c747` 加候选变更；开发方与验收方全量 `pnpm verify` 均退出 0（13 条 DB/API 集成测试按既有环境门控跳过），`pnpm schema:check` 32/32 一致，ADR-3 边界 88 文件 0 违规，新增单测 30 条通过，19 个变异全部拦截。关键实测：AC1 独立 20 组含人造环与 related 边样本仅以 hard∪soft 做 Kahn 全部 20/20 无环、全部节点覆盖、related 原 ID 可回查且剪环有告警；AC2 soft 置信度 0.99 高于 hard 0.4/0.5/0.6 时仍只剪 soft 边；AC3 两次剪环 related 2→4（增量=剪边数），原字段保留且 why 追加「（因形成循环依赖已自动降级，请人工核对）」；AC4 同章同标题不重叠（编辑距离门槛：NFKC/去空白/小写归一后 Levenshtein ≤2 且相似度 ≥0.88）与不同标题同文档页幅 IoU=0.875（严格 >0.7）分别合并，均不命中与 IoU=0.7 边界保留两节点；AC5 空页在同文档页幅内回退绑定正确块、weight.confidence 0.8→0.64 并告警，整段无据节点待补未发布，未借用他文档同页同块 ID。非阻塞观察：`S5Node.weight` 可选，S3 节点不带权重；回退时以 `confidenceAdjustments` 记录系数 0.8 并在告警提示，下游 S7/AGENT-07 装配权重时需消费该调整以保证全链路降权。
- 本轮 2026-12-15 已交付并通过独立验收：`ENGINE-11`（`71cfc30`）、`AGENT-03`（`75b2631`）、`MEDIA-01`（`f7dbd22`）、`AGENT-04`（`2ae6410`）、`AGENT-05`（`eab9264`）、`AGENT-06`（`b7b6045`）、`AGENT-07`（`a80f13a`）、`API-01`（`0f276cd`）、`API-03`（`4ee5daa`）；报告见 `qa_reports/ENGINE-11-round1.md`、`AGENT-03-round1.md`、`MEDIA-01-round1.md`、`AGENT-04-round1.md`、`AGENT-05-round1.md`、`AGENT-06-round1.md`、`AGENT-07-round1.md`、`API-01-round1.md`、`API-03-round1.md`，本轮裁决与口径见[第十一节](#engine-11--agent-03--media-01-本轮负责人裁决2026-12-15负责人确认)及 AGENT-04/05/06/07、API-01/API-03 小节。
- **本轮 AGENT-06 验收归档**：round 1 AC1–AC4 全 PASS，报告见 `qa_reports/AGENT-06-round1.md`。共同基线为 dev HEAD `b1ad71f` 加 7 个待提交变更；开发方与验收方全量 `pnpm verify` 均退出 0（DB/API 集成测试按既有环境门控跳过），`pnpm schema:check` 32/32 一致，ADR-3 边界 88 文件 0 违规，构建后 dist 导出冒烟通过。关键实测：AC1 随机 50 题 share 和最大偏差 1.11e-16 < 1e-9；AC2 真实 `qwen3.8-flash` 对主金标 50 题 Top-3=1.0（50/50）、Top-1=0.98、0 兜底/0 非法 nodeId；AC3 仅课件无模型调用且 `skipped=true`/`overallConfidence=low`，仅范围产出 1 条 ScopeSignal、仅作业产出 2 条 HomeworkItem；AC4 范围文本含肯定重点 A 与明确不考 B，模型误报时仅 A 进入 `matches`、`scopeNegatedExcludedCount=1`，模型失败词面兜底同样仅保留 A。非阻塞观察：§5.4 的 S6 模型角色写 `fast + reasoning`，实现实际真题/范围使用 reasoning，题干切分/作业/否定守卫为确定性代码（不影响 AC）；真实 LLM 单次运行 Top-3 相对 0.65 阈值余量 0.35。
- **本轮 WEB-06 / AGENT-08 验收归档**：WEB-06 round 1 AC1–AC4 全 PASS（`qa_reports/WEB-06-round1.md`）；AGENT-08 round 1 AC1–AC5 PASS、AC6 FAIL（`qa_reports/AGENT-08-round1.md`），修复模板裸正则后 round 2 AC1–AC6 全 PASS（`qa_reports/AGENT-08-round2.md`）。共同基线为 dev HEAD `b7025d4` 加 25 项候选变更（round 1 整表 SHA-256 `958df48ab37ab8e0a6c5fc8cd37b7c10940e995732b846cbf7af85f4eff30c00`；round 2 仅 `packages/agent/src/stages/s9-quiz.ts` 与 `s9-quiz.test.ts` 变更，整表 `1357e17b3d9e157b9c371ce9e04b3794c33433242e91beb3f9295e8fe426865f`）；开发方与验收方全量 `EXAMGRAPH_TEST_DATABASE_URL=postgresql://examgraph:examgraph_dev@localhost:15432/examgraph EXAMGRAPH_PG_TEST=1 pnpm verify` 均退出 0（agent 16 文件 129 测试、web 17 文件 103 测试、apps/api 18 文件 99 测试、根 14 文件 115 测试），`pnpm schema:check` 32/32 一致，ADR-3 边界 88 文件 0 违规，Playwright e2e 15 passed。关键实测：WEB-06 不可达快捷入口写入 `dailyBudget 60→90` 与 `target 80→60（p′=0.7，margin=5）` 并重算、4 卡徽章与 `modes[0]` 不一致 0、真实 Fastify+Postgres 下完成写入与重算 128 ms（横幅 125 ms）、音频 pending/none 灰点提示与学习路由正确；AGENT-08 真实 `qwen3.8-flash` 主金标 50 节点独立重算 `meanSourceCoverage=0.8357≥0.75`（分布 7/7/7/29）、251 段缺失合法 evidence 0、Markdown 清洗保留数学与术语、模型不可用/超预算降级原文大纲可回查、定向重写达标段 diff 为空、S9 人工/模板/AI 盲验一致与不一致/L0 开放自检单列及日期分数误触发回归 `templateFalsePositiveFree=true`。开发方守卫变异共 20 个（WEB-06 6 个、AGENT-08 round 1 12 个、round 2 修复 2 个）全部被拦截。
- **本轮 MEDIA-02 / WEB-14 / WEB-10 验收归档**：MEDIA-02 round 1/2 AC2 FAIL（真实金标例题公式误读，依次修复 ASCII 运算符/连字符/斜杠/转义下划线、标识符下划线/截断 MAC/范围连字符/十六进制/逗号），round 3 AC1–AC5 全 PASS（`qa_reports/MEDIA-02-round3.md`，历史保留）；WEB-14 round 1 AC1–AC3 全 PASS（`qa_reports/WEB-14-round1.md`）；WEB-10 round 1 AC2 FAIL（金标 50 节点异步 ELK 布局后视口未重算、节点越界不可点击），修复 `fitView`（未手动交互才执行）与 `min-zoom 0.02` 并补金标回归 e2e 后 round 2 AC1–AC3 全 PASS（`qa_reports/WEB-10-round2.md`，历史保留）。共同基线为 dev HEAD `824d205` 加候选变更；全量 `EXAMGRAPH_TEST_DATABASE_URL=... EXAMGRAPH_PG_TEST=1 pnpm verify` 均退出 0（media 44 测试、web 117 测试、api 99 测试、根 115 测试），`pnpm schema:check` 32/32 一致，ADR-3 边界 88 文件 0 违规，Playwright e2e 22 passed；MEDIA-02 round 3 AC2 102 条例题公式无反斜杠命令且 16/16 期望口语一致；WEB-10 80 节点 3 次加载 436–491 ms、金标 50 节点 50/50 可见并点击 3 节点高亮集合与独立 BFS 一致；开发方守卫变异共 22 个（初轮 14、round 2 修复 4、round 3 修复 4）全部被拦截；依赖批准记录见 `docs/upstream-reuse.md`。
- **本轮 API-02 / WEB-11 验收归档**：API-02 round 1（`qa_reports/API-02-round1.md`）与 WEB-11 round 1（`qa_reports/WEB-11-round1.md`）均于共同基线（HEAD `732ac2eb24a1ccdcd3052427a20dbe5348702463` + 12 个待提交变更，`BUNDLE_SHA256=e67054dc53790af1edc052240e5532b42d306b8f88446c7aa8d1efc34b6a5878`）由全新上下文独立子代理验收全项 PASS。全量 `EXAMGRAPH_TEST_DATABASE_URL=postgresql://examgraph:examgraph_dev@localhost:15432/examgraph EXAMGRAPH_PG_TEST=1 pnpm verify` 与 `pnpm schema:check`（32/32）全退出 0（`apps/api` 20 文件 110 测试、`apps/web` 22 文件 126 测试、根 14 文件 115 测试），ADR-3 88 文件 0 违规，密钥扫描 0 命中，全量 Playwright e2e 24 passed。开发方 16 项守卫变异（API-02 8 项、WEB-11 8 项）全部拦截。**实测风险披露**：API-02 AC1 在真实 `qwen3.8-flash` 下，QA 3 次实跑均 ≤15s/≤60s（干净 HTTP 200 轮次首屏 `14,265 ms`、余量 `735 ms`，前 3 `34,240 ms`，前 5 `51,025 ms`），但开发方单次实测首屏曾达 `21,989 ms`（`.tmp/workflow/api02-live-ac1.json`，因首轮触发 S8 重写/尾延迟）；后续接 S1–S12 管线及 `GATE-01` 时需关注并发度与尾延迟稳定性。另记非阻塞观察：`POST /rewrite` 仅按 `task='lecture_rewrite'` 去重未与 `lecture_batch` 互斥；`EdgeEditor.vue` 为画布下方 `<aside>`、Naive UI 错误 Toast 默认白底黑字+红叉图标、Vue Flow `smoothstep` 存在局部穿节点/遮挡、`stableEditsHash` 忽略 `addedEdges[].evidence`。
- **本轮 WEB-07 验收归档**：round 1（`qa_reports/WEB-07-round1.md`）判 `FAIL`（AC1/AC2/AC4 PASS；AC3 检出 `<250ms` 快速切换时 `scrollSaveTimer` 惰性读取响应式 refs 串写 `scrollY`；真实栈另检出跨会话 `misunderstood` 全量替换删旧行及默认 `60/min` 限流触发 429）。修复并按负责人裁决增补 `API-03` 可选 `addMisunderstood`（`45e0a94`）后，round 2（`qa_reports/WEB-07-round2.md`）在共同基线（HEAD `af0ae2eb9ab02c37465b53086d6d1c3f5919b024` + 24 个待提交变更，`BUNDLE_SHA256=9abb564107b4b3789aa354708e5c56f582554eee0ad2c7bcd221d62b0ad73255`）由全新上下文独立子代理复验全项 `PASS`：AC1–AC4 全过，双向 `<250ms` 快速导航（`nav-prev`/`nav-next`）零串写，`addMisunderstood` 跨会话叠加去重/`selfcheck_failed` 保留/`dry-run` 零写入/非法 nodeId `400`/`misunderstood` 向后兼容全过，默认 `RATE_LIMIT_GENERAL=60/min` 下 8 节点 + 8 次切 tab（`49/60`）、10 节点无切 tab（`51/60`）、8 节点冷加载（`48/60`）均零 429，`.scroll-area` `position: relative` 与 `acknowledgePrivacy()` 保留 `aiExplainEnabled` 均闭环。全量 `EXAMGRAPH_TEST_DATABASE_URL=postgresql://examgraph:examgraph_dev@localhost:15432/examgraph EXAMGRAPH_PG_TEST=1 pnpm verify`、`pnpm schema:check`（32/32）及 28 条 Playwright e2e 退出 0；ADR-3 88 文件 0 违规、密钥扫描 0 命中。**非阻塞 P2 观察**：`Learn.vue` 中 `navigateNode`（line 561）与 `watch([courseId, nodeId])`（line 585）重复调用 `persistCurrentIfDirty()`，在 10 节点 + 10 次切 tab 压力场景下多发 9 次 `POST /state` 并导致第 61 次计入限流请求 `GET /quiz` 触发 1 次非阻断 429（静默为空数组）；另 `stores/learn.ts` 当前课程级 `/audio`·`/diagrams` 404 缓存在 `WEB-12/13` 上线部分节点资产前须改为按 `nodeId` 缓存，`client.ts` 中 `PlanDryRunRequest` 待补齐可选 `addMisunderstood?: string[]`。
- **本轮 WEB-08 / WEB-09 验收归档（含 WEB-07 P2 去重闭环）**：round 1（`qa_reports/WEB-08-round1.md`、`WEB-09-round1.md`）自身全部 AC 与真实栈核验均为 `PASS`，但因同批 `api02.integration.test.ts:573:24` 在全量 `pnpm verify` 负载下触发 `Unhandled Rejection: LLM_TEMP_FAILURE`（`VERIFY_EXIT=1`）判 `FAIL`；修复 `genStarted` 同步信号（`629015c`）并顺手收口两项观察项（`Learn.vue` 低覆盖 `verified` tab 角标、`PracticeView.vue` `!isDone` 汇总文案）后，round 2（`qa_reports/WEB-08-round2.md`、`WEB-09-round2.md`）在共同基线（HEAD `cc7f958d7fb81fb1d36c7d13bbe96f247f120b42` + 21 文件，`BUNDLE_SHA256=165aa30411ccac2e3f287b451b64d7cd7260c78efdc8db20b92b4a8cf8ac1bb4`）由全新上下文独立子代理复验全项 **`PASS`**：`WEB-08` AC1–AC4（长尾段 8/8 精确高亮跟随、50 份主金标 120/120 公式 `.katex` 零报错且 `trust: false` 防 XSS、没懂反馈 `penalty 0→0.25`/`confusion` 截顶 `1`、`degraded` 与低覆盖 `0.45`/`0.59` 均显 `讲义精简版` 及 `以原页为准` 横幅、`0.60` 恢复正常、`Last-Modified`/缺失回退/术语表/定位原文）；`WEB-09` AC1–AC3（单选/判断/数值容差 `0.5` 各对错 6 次 HTTP 200 准确含解析、抓包 `/grade` 严格 `["answer","itemId"]` 且 `/quiz` 零泄露、`2/3` `0.6→0.62` 与 `3/3` `0.98→0.95` 保留 `done` 并落库 `practice` 事件、`!isDone` 组 `0/3` `0.6→0.42` 显 `不改变完成状态`、`trustTier`/L0 开放自检不判分/跳过/失败移出 `done` 与 `addSelfcheckFailed` 保留旧行/`dry-run` 零写入/`400` 校验）。批次检查：`EXAMGRAPH_PG_TEST=1 pnpm verify` `exit 0`（`UNHANDLED_HITS=0`）、`api02` 连跑 5 次全 `0`、`pnpm schema:check`（32/32）、`web build`（`817ms`）、`test:e2e`（`31 passed`）、ADR-3 88 文件 0 违规、密钥扫描 0 命中；**`WEB-07` P2 真实栈去重回归**：10 节点 + 10 次切 tab `totalRateLimitedRequests=55 (<60)`、`count429=0`、`maxPostStatePerNav=1`、后退/前进可写回、双向 `<250ms` 零串写。开发方 11 项守卫变异（`M1`–`M11`）全部拦截。**非阻塞观察**：真实 Fastify 未挂载 `/audio`·`/diagrams` 返回 404（20 条网络 console error，非网络与 `pageError` 为 0）；`ENGINE-04` 在两节点小课下将 `selfcheckFailed` 排入 `sprint`（`design.judgments` 仅含 `plan.tasks`）；`stores/lecture.ts` 若未来重写缺 `last-modified` 可能保留旧时间戳；`PracticeView.vue` 的 `isDone` 横幅在同页随后自检失败时会响应式切换文案。
- **本轮 WEB-15 验收归档**：round 1（`qa_reports/WEB-15-round1.md`）在共同基线（HEAD `297e80f5d2be41b682e8be82afc0df05ba871325` + 20 文件，开发方 `BUNDLE_SHA256=809f475744af10d0a8d86e287d3a6f6d03cffa9cc760ccd65e804a3dc039fbb7`）由全新上下文独立子代理验收全项 **`PASS`**：真实 Docker 栈覆盖 manifest 8 门课件（4 PPTX 经 `examgraph-libreoffice-parse08` 渲染全 `identity` + 4 PDF 全 `nonZeroRot=0`），40 处抽检自动 37/40（92.5%）且人工复核 3 例误报截图后视觉 40/40（100%）；`1440→900` 缩放归一化零偏移 + `0/90/180/270°` 旋转 + DPR=2；`ratio_mismatch` / 真实扫描件 `data-structures` / `no_pdf` / D2-6 `unknown` / 重复词 / 历史残留 `bbox` 备注禁框全过；`minutes` 调参 UI `35 ms` / 墙钟 `115 ms` 并持久化重算；D2-4 签名 URL TTL=300s `variant=render` 与跨账号 404 隔离。批次附加检查：`EXAMGRAPH_PG_TEST=1 pnpm verify`（`exit 0`）、`schema:check`（32/32）、`web build`（`856ms`）、`test:e2e`（`33 passed`）、ADR-3 88 文件 0 违规、`engines.node` 维持 `>=22.12.0 <23.0.0`、密钥扫描 0 命中。开发方 11 项守卫变异（`M1`–`M11`）全部拦截（初跑 `M1`/`M6` 存活，已补强真实 HMAC 非法 `variant` 与备注残留 `bbox` 守卫后复跑 `11/11` 拦截）。**非阻塞观察**：`EvidenceDrawer.vue` `.note-item` 缺 `overflow-wrap: anywhere`（长 URL 轻微溢出）、默认 `examgraph-libreoffice` 容器缺 `cwebp`（`parse08` 容器含）、`ratio_mismatch` 点击块未调 `scrollIntoView`、`examgraph.md §6.7` 可后续同步方案 B 说明。**同批 `GATE-02` 暂缓（§6 冲突）**：真实栈预检发现 `examgraph.md §4.5` `minChunk: 15` 导致 `tcpip-routing-2026`（49/50 节点 `minutes < 15`，15/15 根节点 `< 15`）与 `public-health-surveillance`（12/12 `< 15`）在默认参数下均返回 `tasks: 0`，待负责人裁决改预置数据 / 改规格引擎 / 显式传参方案后推进。
- **本轮 GATE-02 / AGENT-08（round 3–4）验收归档**：`AGENT-08`（`b2d3286`，`qa_reports/AGENT-08-round4.md`）AC1–AC6 全 `PASS`；`GATE-02`（`720adb9`，`qa_reports/GATE-02-round4.md`）在正常档（无 `§11.2` 裁剪）AC1–AC4 全 `PASS`（round 1/2/3 历史报告与 `data/reports/gate02-human-walkthrough-{2026-12-22,r3-2026-12-23}.md` 原样保留）。round 4 共同基线为 `HEAD c4a64a0` + 38 文件（`BUNDLE_SHA256=b04521ac22f04f9540b88eb370d7c1e6645e3a5a32d8702eba07fb048036b7b4`），独立全量检查 `EXAMGRAPH_PG_TEST=1 pnpm verify`（`1129 passed | 6 skipped`）、`schema:check`（32/32）、`web build`、`test:e2e`（33/33）、ADR-3 88 文件 0 违规、真实密钥命中 0。关键决策与遗留观察见 §十一「GATE-02 / AGENT-08（round 3–4）裁决、实现口径与观察项」。
- **本轮 MEDIA-03 / API-04 验收归档**：`MEDIA-03`（`6a31017`）与 `API-04`（`c655d2d`）共同候选基线为 `HEAD e8e0e67` + 22 文件（`BUNDLE_SHA256=fd5e3054ea4a36c2299ca9fd1bc3e5fc6aa9bb493daccb67ced21f468dd3f3a8`）。`API-04` round 1/2 因遗留 `public.audio_assets` GC 与非默认 `audio/` 键失败重试遗留判 `FAIL`（历史报告保留），修复后 round 3（`qa_reports/API-04-round3.md`）AC1–AC3 与全量检查全 `PASS`（`VERIFY_EXIT=0`、`1152 passed / 6 skipped`、`DB_TEST_EXIT=0` `44/44`、`SCHEMA_EXIT=0` `32/32`、`tts.ts` 软删双竞态探针 `PASS`）。`MEDIA-03` round 1/2（`qa_reports/MEDIA-03-round1.md`、`MEDIA-03-round2.md`）AC1/AC3/AC4/AC5 与全量门禁均 `PASS`（`VERIFY_EXIT=0`、`1152 passed / 6 skipped`、`SCHEMA_EXIT=0` `32/32`、`BF_EXIT=0`、ADR-3 `88` 文件 `0` 违规、`23` 文件密钥扫描 `0` 命中），AC2 在 round 2 因人工记录表头/声明误标 `startMs`（41/41 实测为 `endMs`）判 `FAIL`，2026-12-25 负责人书面特批采纳方案 B 闭环归档（原件未改、勘误与特批依据见 §十一，round 1/2 `FAIL` 报告保留）。开发方 18 项守卫变异（`M1`–`M18`）全部拦截；复用锁文件已有 `fflate@0.8.4`（零新增包，见 `docs/upstream-reuse.md`）。
- **本轮 WEB-12 / WEB-16 验收归档**：`WEB-16` round 1（`qa_reports/WEB-16-round1.md`）AC1–AC2 及附带边界全 `PASS`；`WEB-12` round 1（`qa_reports/WEB-12-round1.md`）AC1–AC4 `PASS`、AC5 因暂停拖动 95% 误触发 `audio_end` 与 `AbortError` 误报/滞留 `mediaError` 判 `FAIL`，修复后 round 2（`qa_reports/WEB-12-round2.md`）AC1–AC5 全 `PASS`（真实 61.392s 方舟 MP3 32.56s 7 次切换 `+6`–`+205 ms`、40ms 采样最大 `158 ms`、5 句点击 `+10`–`+50 ms`、倍速零请求且 `preservesPitch=true`、axe 两态 `0` 违规与 11 组对比度 `6.7:1`–`17.85:1`、热起播 `1/25 ms`、本地冷 D7 首片 `429 ms`、暂停拖 95% 与末尾短播 `1492 ms` 均 `0` 误报、真实播至 `90.44%` 报 `1` 次 `audio_end` 且 `p=0.4` 未变、`stores/learn.ts` 节点级 404 缓存隔离与清除通过）。共同基线 `HEAD 8a8692a737775294ba7c58f8c8bc271831d32576` + 26 项待提交变更（开发方 `BUNDLE_SHA256=5604c1e6fb15a26439a0334942260943356cc95f1641a71d34251d017581e506`，验收方 `path:sha256` 指纹 `90dbb1a5ba09dc175c05f132f3a1ba6aa431edd099499c3031012b5a615b4f1e` 前后一致）；开发方 20 项守卫变异（`M1`–`M20`）全拦截；`EXAMGRAPH_PG_TEST=1 pnpm verify` 退出 `0`（验收方首跑 `export-json-schema.test.ts` 遇 Windows `UNKNOWN` 瞬态后重跑全绿）、`schema:check`（32/32）、`@examgraph/web build`（`dist` 零 `axe` 泄漏）、`test:e2e`（`37 passed`）、ADR-3 88/0、密钥扫描 0 命中。**非阻塞遗留与环境发现**：① **P3 跨浏览器**：`ListenView.vue:212-219` 中 `loadedSourceKind.value = target.kind;` 位于 `if (loadedSourceKind.value === 'chunk' && target.kind === 'stream')` 之前，导致 `carriedPlayedIntervals` 未生效（Chromium 换 `blob:` 后仍保留 `played`，Safari/Firefox 等严格浏览器后续需将 `prevKind` 提前保存并补测）；② **环境库漂移**：本地既有 Docker `examgraph` 库缺少 `api.course_deletions.candidate_audio_keys` 列（系 `0003_media03_api04.sql` 在 round 3 被就地追加列而旧库已登记 4 迁移已应用），须在需要用共享 dev 库测试 `DELETE /courses/:id` 时另行决定补列或重迁移；③ **口径观察**：`examgraph.md §1.3` 冷缓存 `< 3 s` 在线方舟首片合成 TTFB 尚未实连验证（历史 `report.json` 2 片总耗时 `21,615 ms`），本地注入 `250 ms` 首片下 D7 前端起播开销约 `189 ms`（总 `429 ms`）；④ `WEB-16` P3 UI 观察（AI 关闭后左栏 `LearnOutline` 仍含讲义标题、试听未截断自动停、`open-privacy-panel` 按钮全宽、删除 Toast 遮挡顶部导航、`docs/privacy.md` 为 `<code>` 文本）。
- **本轮 AGENT-09 验收归档**：round 1（`qa_reports/AGENT-09-round1.md`）AC1/AC2/AC3/AC5 与批次门禁全 `PASS`，AC4 因 `n-dns.svg` 跨层边标签「成功」遮挡 `DNS` 与药丸重叠判 `FAIL`；修复前向跨层绕行、标签置顶/避让与 P3 菱形留白/词边界折行/自环锚点后，round 2（`qa_reports/AGENT-09-round2.md`）确认 `n-dns.svg` 闭环但新检出 `n-rip.svg` 因同列更宽菱形误触发绕行穿透 `n3` 矩形（P2）判 `FAIL`；补充 `sameCol` 排除、`maxBottomInHorizontalSpan` 全局避让、`n-rip` 曲线回归测试并重导同步字节后，round 3（`qa_reports/AGENT-09-round3.md`）在 `HEAD bbe0c23` + 19 文件（开发方 `bundleSha256=c1dc4569af0824222b3278dfa758fc4654ef1a3a476b37e438de58e5bd5b9cc0`，验收方 `COMBINED_SHA256=047a1bff1ad9c00c4806a6e3788fa05b794086ccfe7cf7ea52c21418d4f435f1` 前后一致）独立验收 **AC1–AC5 全 `PASS`**：主金标 50 节点 `qwen3.8-flash` 一次通过 `45/50=90%`、定向重写 `5/5`、降级 `0/50=0%`、I9 违例 `0`；真实 Postgres 集成 `4/4`（并发 4 次普通请求 1 job/1 生成、重复 `reused:true`、L2 变体 `seq=1/2` 且第 4 张 `422` 总数 `3`、禁用 L2 `422`、配额耗尽 `422`）；Playwright Chromium 52/52 独立 SVG 零错误/零重叠/零裁切/201 点曲线零穿框；`diagrams.json` 重渲染与 `gold-report.json` `svgBytes` 0 差异；`EXAMGRAPH_PG_TEST=1 pnpm verify` 退出 `0`、`schema:check` 32/32、ADR-3 88/0、密钥扫描 0 命中；开发方 15 项守卫变异（`M1`–`M15`）全部击杀；仅复用锁文件已有 `elkjs@0.12.2`（`docs/upstream-reuse.md`）。**非阻塞遗留观察**（均不影响主金标 50/50）：① 合成极端对抗图检出 `svg.ts` 启发式三次贝塞尔 4 项边界（`real_elk_c5` 目标正下方节点被绕行弧穿过 8/201 点、7 平行边上移侵入 `caption`、`sameCol` 中心对齐与 `elkjs` 左对齐差异、超高节点/起点正下方硬编码边界），后续可评估改用 `elkjs` 原生 `edge.sections`；② `§5.10`「预取 2 个」可由 `WEB-13` 客户端触发；③ `enqueueDiagramBatch` 遇 `lecture === null` 仅发 `asset_failed(degraded=false)` 未落 `degraded` 行；④ 金标无 `sequence` 节点（D9-2 仅单测验证）；⑤ 金标均值 `4,381 token/图`（高于 §5.10 估 `2,500`）且完成后 `api.monthly_usage` 待全管线 S12 结算写回；⑥ `n-link-state.svg` 2 条非 7 类例外词标签已过 C4。
- **本轮 WEB-13 验收归档**：round 1（`qa_reports/WEB-13-round1.md`）AC1–AC4 全 `PASS`，额外核查检出 `DiagramView.vue:210` `closest('[data-node-id]')` 命中祖先致学习页背景拖拽平移 100% 失效（P1）及 `stores/diagram.ts` 缺 `courseId` 跨课程同 `nodeId` 串图（P2）判 `FAIL`；修复为 `closest('.diagram-node')`、`${courseId}::${nodeId}` 键、移除 `fitToViewport` 双倍 `- geom.minY * nextScale` 偏移并在 `web13.spec.ts` / `stores.test.ts` 补齐回归与 `M10–M12`（3/3 击杀）后，round 2（`qa_reports/WEB-13-round2.md`）在冻结基线 `HEAD e83566c` + 33 文件（`BUNDLE_SHA256=2fd3c236e4bc3427c2ecfc717ff262ec0829b299e4b4db7ce29ae589794bed03` 前后一致）由全新上下文独立验收 **全项 `PASS`**：`n-dns` 坐标像素误差 `0.012px < 2px`、2/3 列 `compare`、降级态截图、SSE 冷加载原地替换、PNG `1248×600`（2x）与 `1742×700` 目视锐利、拖拽平移/节点零平移、跨课程 `c1→c2` 隔离、缩放/`fit`/悬浮/高亮/SVG 导出/L2 3/3 禁用/D9-4「锚定不适用」/查看依据全过；`VERIFY_EXIT=0`、`schema:check` 32/32、双端 build、`test:e2e` 39/39、ADR-3 88/0、密钥扫描 0 命中。P3 观察项（`fitToViewport` 高自环 `vpH - 24` 轻微上偏、`variantsEnabled` 未从配置透传、`EvidenceDrawer.vue:338` 外部 mock 缺 `edits`）均已单独留痕，未混入 AC 证据。
- 下一批候选（以 `pnpm workflow:context` 重算为准，非批准）：继续完成 **`GATE-01`**（round 1 FAIL，见 `qa_reports/GATE-01-round1.md`；维持 S1–S7 最终图 `hard` 边 F1 ≥ `0.65` 门槛，先调优 S2→S3→S4 再开 round 2）。
- **本轮 AGENT-07 验收归档**：round 1 AC1–AC4 全 PASS，报告见 `qa_reports/AGENT-07-round1.md`。共同基线为 dev HEAD `35d6418` 加 7 个待提交变更；开发方与验收方全量 `pnpm verify` 均退出 0（DB/API 集成测试按既有环境门控跳过），`pnpm schema:check` 32/32 一致，ADR-3 边界 88 文件 0 违规，构建后 dist 导出冒烟通过。关键实测：AC1 经 `assembleCourseGraph` 产出 3 节点/2 边图谱通过 `CourseGraphSchema`（`schemaVersion=2`），权重和 99.99999999999997，空证据节点被 ZodError 拒绝；AC2 首调即耗尽（底层仅 1 次调用）与第 2 题耗尽（底层仅 2 次调用）均停止后续模型调用、丢弃不完整 S6 信号并以大纲兜底发布，带 `TOKEN_BUDGET_EXCEEDED` 告警，无节点与全待补均 `status=failed`/`published=false`/无 graph；AC3 仅删 `tmp/jobs/<jobId>/` 下临时对象，保留正式产物及前缀邻近/其他任务 key，清理后发 `done`；AC4 14 行账本含 5 次重试 3 次缓存命中，Token `prompt=14900/completion=4020/total=18920`、字符 `2510`、重试 5、缓存命中 3，与 `done.cost` 一致。非阻塞观察：`runS7Pipeline` 省略 `signals.scopeConfirmed` 时按 `scope.length>0` 默认确认（与 ENGINE-07 默认 `false` 不一致，建议调用方显式传参）；带权入参节点经 S5 回退再经 S7 会按 ENGINE-07 重算 base confidence，金标/预置图不入 S7 重算。

- **本轮 API-01 验收归档**：round 1 AC1–AC6 全 PASS，报告见 `qa_reports/API-01-round1.md`。共同基线为 dev HEAD `3111721` 加 28 个待提交文件；开发方与验收方全量 `EXAMGRAPH_PG_TEST=1 pnpm verify` 均退出 0（apps/api 16 文件 88 测试含 11 条集成、根 14 文件 115 测试），`pnpm schema:check` 32/32 一致，ADR-3 边界 88 文件 0 违规，`pnpm db:migrate` 幂等（已应用 2 迁移）。关键实测：AC1 Last-Event-ID 仅补发游标后事件并与 job_events 逐项一致、跨账号 404/匿名 401/非法游标 400、畸形未知事件经 Zod 跳过；AC2 真实默认配置捕获 `: ping\n\n` 首跳 15056 ms/间隔 15055 ms 且不占业务 id；AC3 400/415/429/422 统一错误体与降级 202（`parse_status=degraded` + `ocr_degraded` 诊断）；AC4 文本 8388608/8388609 B 与 multipart 单文件 209715200/209715201 B 精确边界；AC5 10 类越权 404、`examgraph_app` NOBYPASSRLS + 21 表 RLS、5/天 + 3/小时 + 60/分限流、月额度 422 含恢复时间、8 类日志正文标记 0；AC6 quiz 答前投影省略敏感字段、默认容差 2 与显式容差 0.5 边界判分、状态增量保存/同步/新实例读回。非阻塞观察：SSE 轮询与公开签名文件读取直接用 `pool.query`（分别依赖显式 `c.user_id` 过滤与 HMAC token，跨账号 404 与 RLS 实测通过）；`api.monthly_usage` 实际消耗写入由后续管线批次的 S12 接入。开发方本地 24 个守卫变异全部被拦截。

- **本轮 API-03 验收归档**：round 1 AC1–AC4 全 PASS，报告见 `qa_reports/API-03-round1.md`。共同基线为 dev HEAD `e2ffe66` 加待提交变更（`apps/api/src/routes/plans.ts`、`apps/api/src/api03.integration.test.ts`、`apps/api/src/server.ts`、`0002_api03.sql`、迁移日志与 handoff 口径）；开发方与验收方全量 `EXAMGRAPH_PG_TEST=1 pnpm verify` 均退出 0（apps/api 17 文件 94 测试含 API-03 集成 6 条、根 14 文件 115 测试），`pnpm schema:check` 32/32 一致，ADR-3 边界 88 文件 0 违规，`pnpm db:migrate` 幂等（已应用 3 迁移）。关键实测：AC1 已有历史时三类 dry-run（改边、显式状态+参数+反馈、成环 400 `details.reason='cycle'` + 闭合环）中成功预览均 `dryRun=true`，改边 Plan 哈希确与已存不同，前后 plans/state/user_node_state/diagram_judgments/plan_feedback/jobs/job_events/learning_events/lectures/audio_assets 10 类存储快照 SHA-256 完全一致；AC2 固定输入连续 3 次 + 新实例第 4 次请求响应均 200、4131 字节、规范 JSON SHA-256 `fe56f61c040b1f07ba6f1bc23ee72fb54cf6487eed45bd34bb010157e41413c7` 一致，4 条落库 payload 哈希一致且 `engine_version='@examgraph/engine@0.1.0'`；AC3 学习顺序 `[n1,n3,n5,n4,n2]`、判定 none/none/optional/required/required、n2 core(day3,36min)+practice(day4,54min) 跨日拆分，`diagramQueue=[n5,n4,n2]` 唯一且非制图节点不入队；AC4 课程 A 连续 25 版仅保留最近 20 份（源请求 24..5 倒序），课程 B 3 份完整，用户总计划 23。无阻塞/非阻塞观察，开发方本地 31 个守卫变异全部被拦截。
- **本轮 WEB-02 / WEB-04 验收归档**：两项 round 1 共 7 条 AC 全 PASS，报告见 `qa_reports/WEB-02-round1.md`、`WEB-04-round1.md`。共同基线为 dev HEAD `6e53a58` 加 36 个未提交候选文件（23 修改、2 删除、11 未跟踪）；开发方与验收方全量 `EXAMGRAPH_TEST_DATABASE_URL=postgresql://examgraph:examgraph_dev@localhost:15432/examgraph EXAMGRAPH_PG_TEST=1 pnpm verify` 均退出 0（apps/api 18 文件 99 测试含 PG 集成、根 14 文件 115 测试、边界 88 文件 0 违规），`pnpm schema:export && pnpm schema:check` 32/32 一致。关键实测：WEB-02 真实 Chromium→Vite→Fastify→Postgres 上传 2 PPTX + 1 PDF 合并为 1 课程 3 文档；新账号拒绝隐私告知零请求零入库、确认后 `POST /courses` 携带 `licenseAck:true` 并写 settings；`.ppt` toast 与错误区含「请另存为 .pptx」；200 MB 恰好受理、+1 字节拒绝（前端与 API 413 双方佐证，落盘 209715200 B）。WEB-04 预算 20/29 分钟拒绝并禁用保存、30 分钟通过；三档目标分显示 `(0.70,5)`/`(0.85,0)`/`(0.92,0)`；保存请求携带 `target/dailyBudget/examDate/scopeText` 落库，刷新后全部保持。开发方 14 个守卫变异全部被拦截；验收脚本首次运行仅修正临时脚本未 trim 的自身误报，候选代码/断言未改动。非阻塞观察：Windows 本机端口排除范围覆盖 5102–5801（含 5173/5174/5432），e2e 改用 4273/4274，Postgres 暴露 15432，Vite 代理支持 `VITE_API_PROXY`，API/队列集成测试支持 `EXAMGRAPH_TEST_DATABASE_URL` 覆盖连接串；WEB-02 任务中的预置课许可署名按裁决留待预置课批次/后续 API 扩展。
- **本轮 WEB-03 / WEB-05 验收归档**：WEB-03 round 1 AC1–AC3 全 PASS（报告 `qa_reports/WEB-03-round1.md`）；WEB-05 round 1/2 的 AC2/AC3 全 PASS，AC1 机器部分通过但人工计时凭据轮次为 FAIL（报告 `qa_reports/WEB-05-round1.md`、`WEB-05-round2.md` 保留），声明人 GLQ 将各章耗时更正为 `1m23s/1m10s/1m12s`（合计 3m45s，与总耗时/UI 读数一致）后负责人 2026-12-18 人工核验并特批 AC1 PASS 归档。共同基线为 dev HEAD `a1f4af8` 加 19 项候选变更 + 人工记录 `data/reports/web05-human-trial-2026-12-18.md`；开发方与验收方全量 `EXAMGRAPH_TEST_DATABASE_URL=postgresql://examgraph:examgraph_dev@localhost:15432/examgraph EXAMGRAPH_PG_TEST=1 pnpm verify` 均退出 0（web 84 测试、根 115、边界 88 文件 0 违规），`pnpm schema:check` 32/32 一致，Playwright e2e 9 passed，开发方 20 个守卫变异全部被拦截。关键实测：WEB-03 真实栈中近重复节点 `n1`/`n1_dup` 预览去重并在 `done` 后与最终 `CourseGraph` 节点集对齐，清内存刷新从 seq 0 重放与保留页面 `Last-Event-ID` 断线续跑均恢复阶段/节点/游标，checkpoint/done 固定用量 412000/88000 与 8.24%/44.00% 展示且重连不累加；WEB-05 三章 3/3/3 题一次一屏、9 次 `/grade` 与真实 DB ENGINE-08 写库，跳过路径写 `source='manual'` 0.15/0.55/0.90，答前首次加载/取题/SSE/预置均无 `answerKey`/`explanation`/`numericTolerance`，显式/默认容差判分与解析正确。非阻塞观察：预置 quiz 题量（7/3、4）与每章 2–3 题口径归未来 S9/AGENT-08 明确；未来 S9 checkpoint payload 需投影去除敏感字段；客户端从引擎桶导入会加载公开 `grade.ts` 公式（无题目答案/容差数值）。

## 二、环境与命令

- **Node / 包管理**：`package.json` 约定 `node >=22.12.0 <23.0.0`、`pnpm >=11.0.0`（lockfile 用 `pnpm@11.1.3`）。
- **凭据与宿主机工具**：凭据见 `.env.example`（本地开发默认值，非真实凭据），真实密钥放 `.env.local`（已 gitignore）。本机无 `psql` / `dropdb` / `aws` CLI，DB 与对象存储验证脚本一律走 Node 客户端（`pg` / `@aws-sdk/client-s3`）。
- **对象存储**：本地用 **SILO**（`docker.io/pgsty/silo`）替代已下线的 MinIO 官方镜像，保留 S3 API 与 `MINIO_*` 环境变量契约。

```bash
# 依赖（首次或 lockfile 变更后）
pnpm install

# 本地依赖服务（postgres + SILO + LibreOffice）
docker compose up -d
docker compose ps          # 应看到 3 个 healthy

# 每批 feature 交付前的全量检查（lint + typecheck + test + boundaries + strict 正反例）
pnpm verify

# 合成 PPTX 夹具（改动 pptx-builder 后必须重跑）
pnpm fixtures:build

# JSON Schema（改了 Zod 后必须重跑，否则 schema:check 会红）
pnpm schema:export && pnpm schema:check
```

### 全部可用脚本（`package.json`）

| 命令 | 用途 |
| --- | --- |
| `pnpm verify` | 提交前一键全量检查（`lint` + `typecheck` + `test` + `check:boundaries` + `check:strict` + `check:strict --negative`） |
| `pnpm workflow:context` | 无参列候选；`--features 'ID1,ID2'` 取条目，追加 `--spec` 只取相应规格原文 |
| `pnpm verify:scope --features 'ID1,ID2'` | 迭代期局部预检（`--dry-run` 只看计划）；不替代交付门禁 |
| `pnpm lint` | ESLint 全仓检查 |
| `pnpm typecheck` | TS strict 检查（含 9 个 workspace） |
| `pnpm test` | 全量单测（9 个 workspace + 根 `scripts/`） |
| `pnpm test:parsers` | PARSE-11 8 门真实课程 + 4 类畸形/大输入回归与 LibreOffice 转换门禁，输出 `data/reports/parse-matrix.json` |
| `pnpm build` | `pnpm -r build`，按拓扑顺序构建 |
| `pnpm check:boundaries` | ADR-3 包边界检查（`packages/{schema,engine,docparse}/src` 含测试禁 `node:*`） |
| `pnpm check:strict` / `pnpm check:strict --negative` | TS 严格模式正向检查 / 四种违规探针 |
| `pnpm schema:export` / `pnpm schema:check` | 导出 32 份 JSON Schema / 校验与 Zod 零漂移 |
| `pnpm fixtures:build` | 重新生成 6 个合成 PPTX 夹具 |
| `pnpm verify:libreoffice` | PPTX→PDF + 渲染位图字形验收（需容器） |
| `pnpm verify:s3` | 本地 SILO S3 SDK 读写验证（需容器） |
| `pnpm parse03:truth` | 重新生成 `data/fixtures/pptx/parse03-truth.json` 独立 OOXML 枚举真值 |
| `pnpm track01:kappa` | 复算双人标注 Cohen's κ（`< 0.70` 时退出码非 0） |
| `pnpm bench:engine` | 27 工况 × 100 次真实排期/二次判定性能基准，120 节点 p95 达到 100/200 ms 阻断；`--check <report>` 检验报告，`--no-write` 保留归档产物 |
| `pnpm db:generate` | 由 `packages/db/src/schema.ts` 生成增量迁移 SQL |
| `pnpm db:migrate` | 应用迁移并滚动补齐 `learning_events` 月份分区（需 Postgres） |
| `pnpm db:partitions [YYYY-MM]` | 例行补分区，或回填指定月（含迁出 DEFAULT 中的既有事件） |
| `pnpm db:check` | 只读校验库结构与 §3.8 及分区覆盖一致 |
| `pnpm db:reset` | DROP + CREATE 测试库并重放 `init.sql`（⚠️ 会删库） |

## 三、必须知道的坑（都踩过，别再踩）

### 1. Windows + Git Bash 的路径转换

`docker compose exec libreoffice /usr/local/bin/xxx` 会被 MSYS 转成 Windows 路径导致失败。
**解决**：`export MSYS_NO_PATHCONV=1`（已在相关脚本里规避）。

### 2. 管道会吞掉退出码

`pnpm typecheck | tail -5` 后 `$?` 取的是 `tail` 的退出码，失败也会显示 0。
**解决**：用 `${PIPESTATUS[0]}`，或先重定向到文件再取 `$?`。

### 3. BuildKit 不走 daemon 代理

`docker build` 的 RUN 层用 host 网络，宿主直连被墙；**不传** `http_proxy` 反而能走容器网络成功 apt。
`docker-compose.yml` 里 libreoffice 已设 `network: default`，**不要**再加 build args 代理。

### 4. LibreOffice 豆腐块：文本层检测无效

**这是最重要的一个坑。** 容器内 CJK 字体全删后，`pdftotext` **仍能提取出完整中文**，但渲染出来全是空心方框。

- ❌ 用 `pdftotext | grep 中文` 判断 → 假绿灯
- ✅ 用渲染灰度位图 + **相邻重复行比例**判断（正常 6.4%，豆腐块 24.4%，阈值 15%）

实现见 `docker/lo-healthcheck.sh` 与 `scripts/verify-libreoffice.ts`。改这两个文件时务必保留破坏测试。

### 5. PGM 是 P5 二进制格式

`pdftoppm -gray` 输出二进制 PGM，用 awk 按空格切分会把所有字节误判为深色。**必须用 perl 按字节读**。

### 6. prettier 会误改规格文件

`examgraph.md` / `feature_list.json` / `qa_template.md` / `docs/` 已在 `.prettierignore` 里。
**不要**把它们加回格式化范围——`feature_list.json` 曾被重排（1596 增 268 删），已恢复。

### 7. fflate 的 ZIP 时间戳范围

`zipSync` 的 `mtime` 必须是 1980–2099，`new Date(0)`（1970）会抛 `date not in range`。
用 `new Date(Date.UTC(1980, 0, 1))`。

### 8. pnpm 严格模式：根脚本解析不到子包依赖

根 `package.json` 的脚本若 import 子包的依赖（如 `zod`），必须把该依赖也加到**根** devDependencies。

### 9. vitest 子进程里没有 pnpm

测试里要跑脚本时，用 `process.execPath` + `node_modules/tsx/dist/cli.mjs`，别用 `execFileSync('pnpm', ...)`。

### 10. `.github/modernize/` 是外部工具目录

含 telemetry 脚本，**未被 git 跟踪，不是本项目交付物**。已在 eslint/prettier 的 ignores 里，不要动它。

### 11. 0000 迁移里的分区 DDL 是手工补写的

drizzle-kit 不建模分区，`learning_events` 的 `PARTITION BY RANGE ("at")` 与 24 个月份分区 + default 分区
是**手工加进 `packages/db/drizzle/0000_*.sql`** 的。

- ❌ 不要删掉 `packages/db/drizzle/` 重新 `pnpm db:generate` —— 分区会丢，且 snapshot 不会告诉你
- ✅ 改 `learning_events` 结构时照常 `pnpm db:generate`，它只产出增量迁移（已验证无漂移：`No schema changes`）
- 守卫：`packages/db/src/__tests__/migration.test.ts` 断言父表 `relkind = 'p'` 且存在 `learning_events_2026_12`

### 12. drizzle 把 pg 错误包了一层

`db.execute()` 抛的是 `DrizzleQueryError`，原始 SQLSTATE 在 `err.cause.code`（不是 `err.code`）。
断言唯一约束冲突要写 `rejects.toMatchObject({ cause: { code: '23505' } })`。

### 13. fast-xml-parser 会把同名兄弟节点聚成数组 → 文档序丢失（PARSE-05 踩到）

默认解析下对象键是「每个标签首次出现的位置」，同名兄弟节点被收进一个数组。
于是 `m:r` 与 `m:sSub` / `m:d` **交错**时，按 `Object.entries` 遍历会把后面的 `m:r` 提前，
公式线性文本的字符全对、顺序全错（真实样本上 41 个公式只有 15 个文本对得上）。

- ❌ 不要用默认解析树遍历出「文档序」的文本
- ✅ 公式单独用 `new XMLParser({ preserveOrder: true })` 再解析一次（`pptx/formula.ts` 的 `collectFormulaTexts`），
  形状几何仍用默认解析树；按「分支 + 形状 id」索引，遍历口径与 `shapes.ts` 一致
- 守卫：`pptx-formula.test.ts` 的「m:r 与 m:sSub 交错」用例 + 真实样本召回（`pnpm parse05:recall`）

### 14. 新 worktree 首次跑 `scripts/export-json-schema.test.ts` 会红 2 条（Windows）

`core.autocrlf=true` 时签出的 `packages/schema/schemas/*.json` 是 CRLF，而导出脚本写 LF，
字节比对第一次必红、把文件改写成 LF 后才绿。**与本批改动无关**，别去改断言；
提交时不要带上这些仅换行符的改动。

## 四、架构约束与测试文化

- **八条硬约束**以 [`../AGENTS.md` §5](../AGENTS.md#5-硬约束违反会被打回) 为唯一口径（技术栈锁定、ADR-3 包边界、Schema 唯一事实来源、引擎纯函数确定性、不加范围外功能、密钥不入库、不改断言凑绿、强制全新上下文子代理独立验收）。
- **测试文化**：先写测试、看到失败，再实现；守卫用例必须做**变异测试**（把 bug 塞回去确认测试会红）。开发测试全绿只是「可送验」的前提，不能代替独立子代理验收。

## 五、已裁决的设计决策（不要重新讨论）

> 以下裁决均已获项目负责人确认，对应改动已落地或排入下游批次。D2-1..D2-6 逐项细则见[第十一节 D2 决议表](#d2-裁决2026-12-09负责人逐项确认)。

| 议题 | 裁决 | 出处 / 备注 |
|---|---|---|
| 对象存储 | 用 **SILO**（`docker.io/pgsty/silo`）替代 MinIO，保留 S3 API 与 `MINIO_*` 环境变量契约 | MinIO 官方镜像已下线（401 / 410 Gone） |
| `weight.shares` | 不强制归一化，只限制每项 ∈ `[0,1]` | 负责人裁决（SCHEMA-01） |
| `DiagramNode.label ≤ 18 字` | 不在 schema 层强限，交给 §5.10 校验器（MEDIA-04） | 负责人裁决（SCHEMA-01） |
| `PlanParams` | 13 项全部必填（`PLAN_PARAM_DEFAULTS` 供调用方填充） | 负责人裁决（SCHEMA-01） |
| `Plan.sprint` | 保持 `string[]`（节点 id 列表），`SprintTaskSchema` 备用；`plans.payload` 按此落库 | 负责人裁决（原 Q1） |
| §3.8 表的列范围 | 严格只建规格列出的「关键列」，不补 schema 里的额外字段（如 nodes 无 summary/pageSpan、quiz_items 无 usage/explanation） | 负责人裁决（DB-01） |
| `diagrams` 主键 | `(node_id, seq)`，依据 §3.8 备注「同节点多图时加 seq」 | 负责人裁决（DB-01） |
| `learning_events` 主键 | `(id, at)` —— Postgres 强制分区键必须进主键 | 负责人裁决（DB-01） |
| 备注页测试断言 | 从夹具源码自动提取期望字符，不手抄 | 负责人认可（PARSE-03/04） |
| 备注块顺序与 bbox（D1 + D2-1） | 保留在 `DocPage.blocks`，`kind=role='note'` 专用 `order=-1` 且**省略 `bbox`**；消费方将缺失视为不可画框 | 负责人裁决（PARSE-04 / SCHEMA-01 round 2） |
| 解析质量分母 | 200 张真实可见幻灯片文本块精确率与召回率均 ≥98%；逐课失败率按可见源页可用性，`partial` 单列、空白页计成功 | 负责人裁决（PARSE-03 / PARSE-11） |
| PPTX 页序（PARSE-02） | 严格按 `p:sldIdLst` 顺序经 `presentation.xml.rels` 查 Target，不按 rels 条目顺序或文件名字典序 | 负责人裁决，已同步至 `examgraph.md` §5.3 |
| 阅读顺序桶内排序（PARSE-06） | 按 §3.2 规则 4 字面「桶内按 x 升序」，y 中心仅用于 x 并列时兜底；同桶不同视觉行也按 x 先出 | 2026-12-10 负责人裁决 |
| 视觉行合并与桶顺序（PARSE-06） | 「合并为同一桶」实现为并查集分组：组内按 x，组间按组内首个块位置排序（合并组可跨原桶号） | 2026-12-10 归档，已同步至 `examgraph.md` §3.2 |
| 空页证据回退（AGENT-05） | §5.6 只在同文档的节点页幅内找真实依据；回退成功则降置信度并告警，整段无据标待补并排除发布 | 负责人裁决 |
| 答前取题投影（API-01 / WEB-05/09） | §7.1 保留现有 quiz 路径与筛选；响应省略 `answerKey`、`explanation` 与 `numericTolerance`，完整题仅供服务端 `/grade` 判分 | 负责人裁决 |
| 数值题容差（ENGINE-09 / AGENT-08） | §5.11 显式绝对容差优先；缺省时入库前填 `max(0.01, abs(key) × 0.01)`，比较含等号 | 负责人裁决 |

### PARSE-05 / PARSE-10（2026-12-10 负责人裁决）

| 议题 | 裁决 | 出处 / 备注 |
|---|---|---|
| Choice / Fallback 选择 | `mc:AlternateContent` 优先 `mc:Choice`；**Choice 产不出任何可读块**（既无 `m:oMath` 也无文本）时才回退 `mc:Fallback` 并记 `formula_fallback` 警告 | 修掉原实现「无条件取 Choice → 含 oMath 的 Choice 文本为空、整块丢弃、Fallback 图片永不产出」的缺陷 |
| 公式块与 id | 每个 `m:oMath` 一个 `formula` 块，`text` 为该 oMath 内 `m:t` 按**文档序**精确拼接（不 trim、不插分隔符）；形状只有一个 oMath 且无文本块时 id 取 `spN`，否则取 `spN!fK`（K 从 1 起），避免与文本块或彼此撞号 | 文档序必须用 `preserveOrder` 二次解析（见 §三 坑 13）；默认解析树会把交错节点聚成数组 |
| vision 转写契约 | 注入 `FormulaVisionAdapter.transcribe({docId,page,blockId,text,bbox?,signal}) → {latex,speech}`；`parsePptx` 保持同步与确定性，转写是独立异步 pass `transcribeFormulas`；成功判定 = latex 与 speech 均非空且 speech 不含反斜杠命令 | 生产 provider 归 AGENT-02；T2 用契约替身 |
| 超时与失败回退 | `withVisionTimeout`（Web 标准 `setTimeout` + `AbortController`）默认 20 s，超时同时 abort 与 reject；失败或超时一律不写 `latex`/`speech`、不伪造成功，`text` 始终保留线性原文 | `src/vision.ts`，PARSE-05 与 PARSE-10 共用 |
| KaTeX（AC2 渲染器） | 批准 `katex@0.19.1`（MIT）作 `@examgraph/docparse` 的 **devDependency**，只用于测试里的渲染适配器；不引入运行时依赖 | 负责人批准，见 [upstream-reuse.md](upstream-reuse.md) |
| 公式真值与召回（AC1） | 真值由 `src/testing/omml-truth.ts` 在可见页 XML 原文上独立标签扫描（顶层 oMath、`m:t` 非空、不在 `mc:Fallback` 内）；召回 = 命中真值文本的 formula 块数 / 真值数；新样本登记在 `manifest.formulaSamples`，**不计入 §9.4 的 8 门**（避免动既有守卫断言） | `pnpm parse05:recall` 与 `scripts/parse05-formula-recall.test.ts` |
| 真实公式样本（AC1） | `data/fixtures/pptx/discrete-math/10-groups-and-rings.pptx`（cuit_sharing，MIT，1,678,060 字节，75 页；41 个 `m:oMath` 全部在 `mc:Choice` 内、`mc:Fallback` 是图片）。实测 **真值 41 / 解析 41 / 匹配 41 / 召回 100%**，无额外块 | 来源与许可待负责人终审（见该目录 `license.md` 的「已知风险」） |
| VLM 触发口径 | `textOnPage` = 该页 `kind=text` 块字符数合计；② = 该页存在 `role=title` 块且 `imageArea > 0.15`；③ = 该页 `role=body` 的 text/table 块平均字符数（trim 后）< 6，**页面没有正文块（含正文块 trim 后全空）时按平均 0 字处理、同样命中 ③**，`chart`/`formula` 不计入正文平均，放宽 ③ 后已覆盖纯图页不再单写文档级强制路径；④ = `page ≤ 3`；命中按 ①→④ 固定优先级返回规则号 | ③ 的「无正文块」与细则口径为 2026-12-10 / 2026-12-11 负责人裁决；`src/__tests__/vlm-trigger.test.ts` 保持恰好 8 条正反用例，放宽口径的守卫在 `vlm-caption.test.ts` |
| 图注上限排序 | 排序键 = `page × imageArea` 降序，并列按 `blockId` 升序（再按页号、docId、块序兜底）；实际调用集合 = 排名前 120 的候选，按 `(pageIndex, blockIndex)` 定位入选块防止页内重复 `blockId` 超限；**上限按 docId 分组各自计 120**（每门课独立配额） | 分组口径（2026-12-10）与页内重复 `blockId` 防御加固（2026-12-11）均获负责人裁决 |
| 图注结果字段 | `caption`/`keyTerms`/`latex` 写入 DocBlock；模型返回的 `type` **只进 `captionImages` 的结果列表，不写入 DocBlock**（不改 schema 契约）；失败或超时保留可引用的 image 块且 caption 省略 | 2026-12-10 负责人裁决 |
| AC3 解剖图样本与真实 vision（PARSE-10） | 生理学原样本 6 幅去重纯图页 + `data/fixtures/pptx/anatomy-supplement/` 6 幅 Servier Medical Art（CC BY 4.0）独立解剖图（登记于 `manifest.captionSamples`），合并去重共 **12 幅独立解剖图**；2026-12-11 负责人显式授权使用本机 `DASHSCOPE_API_KEY` + `qwen3-vl-plus`（`dashscope.aliyuncs.com/compatible-mode/v1`；旧名 `qwen-vl-plus` 已 404 退役）跑 `pnpm parse10:caption` 实测 | 解除 round 1–3 AC3 阻塞；生产 provider 仍归 AGENT-02 |

## 六、规格疑问索引

原 Q1（`Plan.sprint`）已裁决并并入[第五节](#五已裁决的设计决策不要重新讨论)；原 Q2（SCHEMA-01 AC2 `ZodError.issues[].path` 判定口径）已在 round 2 验收落地。跨 feature 的冲突口径与仍待裁决事项（D4–D11）集中在[第十一节](#十一规格与清单的冲突)。

## 七、DB-01 与月分区运维

已交付（子代理 round 1 全 PASS，报告 `qa_reports/DB-01-round1.md`）：

- `packages/db/src/schema.ts`：§3.8 的 16 张表，列**严格按规格列出的关键列**（负责人裁决，不补 schema 里的额外字段）
- `packages/db/drizzle/0000_*.sql`：drizzle-kit 生成 + 手工补的分区 DDL（见 §3 坑 11）
- `apps/api/src/db.ts`：`createDb()` 工厂，import 无副作用
- 根脚本：`pnpm db:reset`（无 dropdb 时的等价实现）/ `pnpm db:migrate` / `pnpm db:check` / `pnpm db:generate`
- 原交付的 38 条静态契约 + 5 条集成检查，维护后增补一条跨闰月、并发回填的回归用例。Postgres 不可达时集成用例 skip。

### 滚动创建 `learning_events` 月分区

- `pnpm db:migrate` 应用迁移后自动补齐从 2026-01 到当前月之后三个月的所有月份。边界与初始迁移相同，取北京时间每月 1 日 00:00，左闭右开。`pnpm db:check` 只读检查覆盖范围。
- **持续运行的部署需要定时触发。** 在装有本仓库脚本依赖（含 `tsx`）的运维机上，按部署调整 `deploy/cron.d/examgraph-partitions` 中的仓库路径、运行用户和 `PATH`，配置 `DATABASE_URL`，将文件安装到 `/etc/cron.d/`。示例每天 03:17（调度器当地时间）执行 `pnpm db:partitions`。托管调度器或 Windows 任务计划程序可在仓库根运行同一命令。使用能建表、挂接分区并迁移行的数据库角色，监控非零退出码。
- `pnpm db:partitions 2028-01` 可单独预建或回填某月。每个月独立提交。持锁期间父表和 DEFAULT 的读写会等待，耗时取决于积压量。只迁出该月的行，保留 `id` 和 `at`，随后执行 `ATTACH PARTITION`。窗口外的事件仍可写入 DEFAULT。等锁超过 5 秒或挂接失败时，本月事务回滚，重跑会跳过已经挂接的月份。有积压时在低峰运行。
- `learning_events` 主键仍是 `(id, at)`。`id` 由 bigserial 序列分配。

INFRA-01 的严格模式反向探针已接入 `verify`，在独立临时目录编译。`INFRA-01` / `INFRA-02` / `SCHEMA-01` 均已完成 round 2 独立验收，见[验收索引](../qa_reports/INDEX.md)。另注：`documents.kind` 在 DB-01 中仍为 `pdf / pptx` 枚举，D2-5 新增的独立图片（`image`）持久化迁移随 `API-01` 增量补齐。

## 八、目录速查

```text
apps/web/                 Vue 3 SPA（Vite，当前为占位首页）
apps/api/                 Fastify 入口（GET /health）+ src/db.ts + src/adapters/pdfjs.ts（pdfjs-dist@5.4.624）
packages/schema/          32 个 Zod schema + 32 份 schemas/*.json（唯一事实来源）
packages/db/              §3.8 的 16 张表（Drizzle）+ drizzle/ 迁移（含手工分区 DDL，勿删重生成）
packages/docparse/        PARSE-01..11 全量交付：PPTX 解包/页序/形状块/备注与抽取输入/公式转写/阅读顺序/
                          EMU 归一化与失配判定/渲染契约/五类失败降级与 API 映射/VLM 触发与 120 上限、
                          PDF 行解析/紧凑标题/OCR 降级接口、单图页解析、合成与畸形夹具构建器
packages/engine/          已交付：有效图合成（UserEdits 五种编辑）、约束边筛选、Kahn 无环校验与环路径、
                          稳定哈希与记忆化缓存（ENGINE-01）、闭包比率贪心与 1-swap（ENGINE-02）、
                          拓扑装箱与会话（ENGINE-03）、保底及三档分级（ENGINE-04）、四路权重与估时（ENGINE-07）、
                          500 组性质测试及 I5 诊断（ENGINE-05）、掌握度更新（ENGINE-08）、确定性判分（ENGINE-09）、
                          难懂度二次判定与图表预算（ENGINE-10）、性能基准门禁（ENGINE-06）；待开发：ENGINE-11
packages/{agent,media}/ 占位；packages/eval/ 提供 ENGINE-06 基准统计与门禁
scripts/                  workflow-context / workflow-manifest / verify-scope /
                          check-boundaries / check-strict / make-fixtures / verify-libreoffice /
                          verify-s3 / export-json-schema / parse01-baseline / parse03-truth /
                          parse03-metrics.test / parse07-real-samples.test / track01-kappa /
                          track01-manifest.test / db-migrate / db-check / db-partitions / db-reset
docker/                   Dockerfile.libreoffice / init.sql / lo-healthcheck.sh / lo-healthcheck.pptx
deploy/cron.d/            examgraph-partitions（月分区例行维护定时配置示例）
data/fixtures/pptx/       6 个合成 PPTX 夹具 + TRACK-01 的 8 门真实样本 + manifest.json + parse03-truth.*
data/fixtures/annotation/ TRACK-01 双人标注结果、κ = 0.8980 与负责人独立性声明
data/samples/             sample.pptx（LibreOffice 视觉字形验收用）
qa_reports/               独立验收报告（只增不改）+ INDEX.md 汇总表
docs/                     handoff.md / workflow-optimization.md / upstream-reuse.md / annotation-guide.md / kickoff_prompt.md / dev-diary-*.md
```

## 九、合成夹具与真实样本

`packages/docparse/src/testing/pptx-builder.ts` 是**纯函数**，只依赖 fflate，输出字节确定（固定 mtime）。

6 个夹具覆盖：minimal / out-of-order（slide10 在 slide2 前）/ mixed-shapes / notes-heavy / empty-slide / cjk-fonts。

**真实样本已到位（TRACK-01）**：`data/fixtures/pptx/<slug>/` 下 8 门课各一份课件 + `license.md`，
清单与预期特征在 `data/fixtures/pptx/manifest.json`（守卫：`scripts/track01-manifest.test.ts`）。
8 门课现有 4 份 PPTX 和 4 份 PDF。微观经济学 12 页，16 幅图取自 Richard Friberg 的供需章节。第 9 页比较短缺与过剩，第 12 页比较不同供给斜率下的均衡变化。[微观经济学样本说明](../data/fixtures/pptx/microeconomics/license.md)

生理学使用夏威夷大学 PHYL 142L 复习范围和 Servier 图版编成的心血管节选。第 3、5、7、8、10、12 页可用于纯图 VLM 图注评测。逐页来源、改编说明和许可见[生理学样本说明](../data/fixtures/pptx/physiology/license.md)。其余样本的偏差以 manifest 的 `specDeviation` 为准，线代双人标注继续使用原笔记的第二章。

后续选样线索：Pat Morin 的教材源文件可用于核对算法与示意图，Jim Hefferon 的教学页提供线代 Beamer 幻灯片。近代史的《中国近代史》扫描本已有国家图书馆书目号 `023031404024731`，本次未能从文件页核实扫描内容与授权，暂列候选。现行 OCR 样本仍在数据结构目录。[Open Data Structures](https://opendatastructures.org/) · [Linear Algebra 教学页](https://hefferon.net/linearalgebra/teaching.html) · [线代材料许可](https://hefferon.net/source.html) · [近代史扫描件目录](https://commons.wikimedia.org/wiki/File:NLC511-023031404024731-33035_中國近代史.pdf)

合成夹具用于确定性单测；PARSE-03 的真实样本对照真值在 `data/fixtures/pptx/parse03-truth.json`（`pnpm parse03:truth` 生成，抽检记录见 `parse03-truth-review.md`，守卫为 `scripts/parse03-metrics.test.ts`，只统计非空文本形状与表格单元格，不含备注与图片）。

**测试要能容忍真实样本目录为空（skip 而非 fail）**（CI 回归矩阵 PARSE-11 另按真实样本核验，缺样本不能冒充覆盖）。

### TRACK-01 已知遗留（不属 TRACK-01，留后续排期）

1. AC5 的结构性缺陷：A 的结果在 B 完成标注前已存在于同一工作区，规范 §8 第 1 条无法由工具强制（改进方向见 `data/fixtures/annotation/track01-round1-result.md` §4）。
2. §9.4 当前形态偏差：现为 4 PPTX / 4 PDF；微观经济学（12 页 16 幅供需图）与生理学（13 页 6 张纯图页）均为开放材料改编英文节选；数据结构、线代、法理学为 PDF，概率论缺配套 PDF，近现代史有文本层，唯一 OCR 样本由数据结构承担。各课详情见 `data/fixtures/pptx/manifest.json`。
3. §9.1 主金标仍缺同课 6–8 章、120–180 页的配套 PDF 份（当前计网仅含第 1 章 144 页 PPTX）—— 归 `TRACK-02`。

## 十、测试现状（2026-12-12 实跑）

| 范围 | 条数 | 说明 |
|---|---|---|
| `packages/schema` | 81 | 32 个 Zod schema 正反例全覆盖 |
| `packages/db` | 44 | 38 静态契约 + 6 集成（Postgres 不可达时 skip） |
| `packages/docparse` | 192 | PARSE-01..11 全量覆盖（含五类降级 16 条、畸形/大输入回归 4 条、公式/渲染/VLM/合成夹具） |
| `apps/api` | 51 | 既有 42 条 + vision 2 条 + 真实 PostgreSQL 队列/恢复/用量集成 7 条（`EXAMGRAPH_PG_TEST=1`） |
| `apps/web` | 1 | 占位首页组件测试 |
| `packages/engine` | 198 | 既有 119 条 + pack/session(10) + tiers(10) + weights(18) + duration(21) + property(6，含 500 组随机实例) + confusion/design(14) |
| `packages/agent` | 22 | 路由/并发/预算/修复/迟到记账/流式 UTF-8/步骤与退避 |
| `packages/media` | 1 | 占位导出单测 |
| `packages/eval` | 11 | 占位导出单测 1 条 + ENGINE-06 基准与 CLI 门禁 10 条 |
| 根 `scripts/` | 105 | track01-manifest(30)、parse08-samples(23)、check-boundaries(11)、export-json-schema(10)、parse10-samples(8)、parse11-matrix(5)、parse03-metrics(1)、parse05-formula-recall(1)、parse07-real-samples(1) |
| **合计** | **706** | 开发方与独立验收方各自执行 `pnpm verify` 全量通过（含 DB 6 条集成测试） |

历史归档注记：D2 批次的 PARSE-01 round 3 与 PARSE-04 round 4 依负责人特批归档（独立实测均通过，特批接受报告材料缺项）；PARSE-06 与 PARSE-07 均已于 2026-12-10 通过独立子代理 round 2 全项 PASS。详情见 [`qa_reports/INDEX.md`](../qa_reports/INDEX.md)。

## 十一、规格与清单的冲突

2026-12-08 以 `f6716ff` 为起点，对照 69 个 feature 的依赖、任务、验收与产物，覆盖规格 §1–11、已发布 Zod/JSON Schema、16 张业务表、实际样本和归档裁决。执行时查 `feature_list.json` 的对应 ID，涉及公开接口的未决问题查本节。既有报告只说明当时基线；新增的验收描述留到相应开发批次取证。[产品规格](../examgraph.md) · [执行清单](../feature_list.json) · [历史报告索引](../qa_reports/INDEX.md)

### 当前解析批次

| 问题 | 开发与验收采用的口径 | 依据 |
|---|---|---|
| D1 · PARSE-04 AC2 备注顺序，负责人已确认 | 单个备注块留在 `DocPage.blocks`，`kind` 和 `role` 同为 `note`，专用 `order=-1`。正文从 0 连续编号，朗读过滤备注，证据可按页和块 ID 找回原文。**契约已落地**：备注/正文两分支 union，`DocBlock.json` 与 `DocPage.json` 内联块以 `anyOf` 表达（备注 `order.const=-1`，正文 `minimum:0`）；D2-1 同步将 `bbox` 改为可选，备注解析省略该字段，消费方须将缺失视为不可画框。旧数据有非负备注时须在读取边界规范化。PARSE-04 round 3 曾因未执行真实 manifest PPTX 逐页对照而 FAIL；round 4 独立实测 AC1–AC3 通过，负责人特批接受报告未落盘并归档结论，详见报告索引。 | [§3.2、§5.3](../examgraph.md#32-课件抽象docpage-与-docblock) · [Zod](../packages/schema/src/doc.ts) · [导出](../packages/schema/schemas/DocBlock.json) |
| PARSE-01 AC1 统计口径，负责人已确认（2026-12-09） | 5% 偏差门槛按**每份 PDF 的整份汇总**计算：`abs(整份实际文本块数 - 整份基线非空文本行数) / 整份基线非空文本行数 < 0.05`。逐页对照是定位差异与报告证据，不对单页单设 5% 门槛；分母须非零。三份文本 PDF 当前汇总偏差为 2.50%、2.28%、4.32%，逐页偏差仍须如实记录。 | `feature_list.json` PARSE-01 AC1 · 2026-12-09 负责人裁决 |
| PARSE-01 AC3 真实标题，负责人已确认（2026-12-09） | 保留原有大标题规则，但面积不足 5% 的真实标题也应识别。增加字号明显突出和页首居中章节标记两条紧凑标题规则；真值优先取三份实际 PDF 首页，补独立夹具及无标题对照。线代标题低于页内 P90，不能只降低面积门槛。PARSE-01 round 3 独立实测 AC1–AC4 通过；负责人特批接受报告草稿的证据缺项并归档结论，草稿未伪装为完整报告，详见报告索引。 | [§5.2](../examgraph.md#52-解析层三路课件统一为-docpage) · [round 2](../qa_reports/PARSE-01-round2.md) |
| PARSE-04 AC3 备注进入抽取 | T2 在 docparse 用确定性函数拼接正文、备注、页号与块 ID。以 `notes-heavy` 源数据验证保真，单独检查无备注页。T6 的 AGENT-03 运行**实际 S3 入口**，在 LLMClient 边界捕获 `request.user`，对比删除备注前后。这样能发现解析侧正确但调用方忘记传备注的回归。跨包新增公开导出仍走 §6。 | [§5.4](../examgraph.md#54-全阶段表s1s12) · [夹具真值](../packages/docparse/src/testing/fixtures.ts) |
| PARSE-03 AC4 空页 | 可见空页保留原页位置，`blocks: []`。有 `p:pic` 的纯图页应有真实 `image` 块，即使图注失败仍可引用。唯一性只在页内检查。PARSE-06 按 y 分桶、桶内 x，连续 order 只检查可阅读块。 | [empty-slide 与 mixed-shapes](../packages/docparse/src/testing/fixtures.ts) |
| PARSE-06 桶内排序，负责人已确认（2026-12-10） | 按 §3.2 规则 4 字面「桶内按 x 升序」，y 中心只在 x 并列时兜底。round 1 曾实现为「同桶先 y 后 x」，与字面相反，round 2 前已纠正；补「同桶不同视觉行按 x」与「y 重叠 59% / 61% 合并边界」两条守卫。恰好 60% 受归一化浮点误差影响，测试取两侧值。 | [§3.2](../examgraph.md#32-课件抽象docpage-与-docblock) · [round 1](../qa_reports/PARSE-06-round1.md) · [round 2](../qa_reports/PARSE-06-round2.md) |
| PARSE-06 视觉行合并与桶顺序 | 「合并为同一桶」实现为并查集分组：组内按 x，组间按组内首个块的位置排序，因此合并组可跨原桶号。round 2 验收方建议记录该口径，已写入[第五节](#五已裁决的设计决策不要重新讨论)与 `examgraph.md` §3.2。 | [round 2 §八](../qa_reports/PARSE-06-round2.md) |
| PARSE-07 task 4 接线归属 | `CourseGraph.docs[].layoutMismatch` 的写入不在 PARSE-07 交付：本项只交付纯函数判定与解析产物归一化；实际转换尺寸的对照与字段置位由 PARSE-08 的「对实际转换出的 PPTX/PDF 尺寸复用 PARSE-07 判定，记录每文档失配」承担。两轮验收均按 AC 判 PASS。 | [PARSE-08 tasks](../feature_list.json) · [round 2 §八](../qa_reports/PARSE-07-round2.md) |
| 专项样本与跨格式集成 | 当前 4 份 PPTX、4 份 PDF。扫描 PDF 取 `ocrDegradationSample`（数据结构），线代 PDF 无法验证 OMML。生理学有 6 个已标注纯图页，PARSE-10 需要补授权独立图例至至少 10 幅。按原格式分列真值，补充或转换的样本标清来源；8 门矩阵仍逐课实跑。200 张 PPTX 上分别验精确率、召回率 ≥98%，块总数相近不足以证明原文抽对。 | [样本与偏差](../data/fixtures/pptx/manifest.json) · [§9.2–9.4](../examgraph.md#92-离线核心指标) |
| PARSE-10 规则 ③「无正文块」口径，负责人已确认（2026-12-10 / 2026-12-11） | 页面没有 `role=body` 的非空 text/table 块（含空白正文块）时按「平均 0 字」处理，命中规则 ③；`chart`/`formula` 不计入正文平均；放宽 ③ 后已覆盖纯图页，不再单写文档级强制路径。**规格 §5.3 的 ③ 措辞已同步（2026-12-10）**。 | `feature_list.json` PARSE-10 AC1/AC3 · 2026-12-10/11 负责人裁决 · [round 1](../qa_reports/PARSE-10-round1.md) · [round 3](../qa_reports/PARSE-10-round3.md) |

### D2 裁决（2026-12-09，负责人逐项确认）

| 项目 | 裁决 | 影响的 feature / 后续动作 |
|---|---|---|
| D2-1 备注 bbox | `DocBlock.bbox` 改为可选；备注块**省略 bbox**，消费方把缺失视为“不可画框”，禁止高亮 | schema、备注解析、JSON Schema 与开发测试已更新；PARSE-04 round 4 AC1–AC3 独立实测通过，负责人特批接受报告未落盘并归档结论，详见报告索引 |
| D2-2 扫描页识别 | 上传时**显式标记**“扫描件”；未标记但非空文本行为 0 时仍自动进 OCR 降级并告警 | PARSE-01 解析支持扫描页提示、零文本自动兜底并调用注入的 OCR adapter；API-01 定上传标记字段。生产 OCR 服务另行排定。 |
| D2-3 逐页诊断 | `DocPage.diagnostics?: DocDiagnostic[]`，code 至少含 `partial / ocr_degraded / render_failed / ratio_mismatch` | schema 与 JSON Schema 已更新；PARSE-09/11、WEB-15 消费，旧数据兼容 |
| D2-4 私有 PDF 读取 | API 签发 **5 分钟签名 URL**，前端 pdf.js 直读；扫描页再取服务端位图 | WEB-15、API-*；存储凭据不出服务端 |
| D2-5 独立图片上传 | 开放为 `DocKind='image'` 文档：单图 → 一个 `image` 块的 DocPage，走 VLM 图注 | FR-01、DocKind schema、JSON Schema 与解析入口已扩展；上传与存储留 API/WEB，图注留 PARSE-10 |
| D2-6 隐藏页与页号 | `DocPage.page` = 可见页序 1..N；隐藏页不产出；PARSE-08 输出“可见页→渲染页”映射，证据定位按映射 | PARSE-02/08、WEB-15；映射不入 DocPage |

### PARSE-12 提案（2026-12-09，未立项）

负责人已确认存储与上限，但决定**暂不写入 `feature_list.json`**，仅在此记录：

- **目标**：对“由形状/连接线构成的关系图页”生成页级 `caption + keyTerms`，不抽边、不改现有块。
- **触发**：`p:cxnSp` ≥ 6；或文本块 ≥ 5 且平均文本长度 < 8 字；或无文本层且图片/组合 ≥ 2。触发集合必须可复现。
- **存储**：`DocPage.pageSummary?: { caption: string; keyTerms: string[] }`，不影响 `blocks`、`order` 与证据 bbox。
- **上限**：不设单课上限，所有触发页都调用。
- **依赖**：PARSE-08（渲染）、PARSE-09（诊断）、PARSE-10（vision 适配）；建议 day T4。
- **立项时待补**：触发规则正反例、真实关系图页抽检、失败降级、现有 blocks/页序不变四条 AC。

本批归档按 2026-12-09 负责人特批执行。SCHEMA-01 round 2 报告完整并独立 PASS；PARSE-04 round 4 独立实测 AC1–AC3 通过，但报告未落盘；PARSE-01 round 3 独立实测 AC1–AC4 通过，但草稿缺少自包含复现步骤及部分原始输出。未补跑测试或伪造验收报告，特批结论和历史轮次见 `qa_reports/INDEX.md`。PARSE-01 round 3 与 PARSE-04 round 4 的独立 `pnpm verify`、`pnpm schema:check` 均退出码为 0；两轮各有 6 条 DB 集成测试跳过。

### 本轮其他负责人裁决

- **D2 的空页证据分支（AGENT-05）**。起始页为空或不能佐证时，只在同文档、该节点的页幅内找真实块。成功则降置信度并告警，整段无据则标待补并从交付图谱排除。S5 增加同页幅有据、全无依据、他文档同号页三种对照。[§5.6](../examgraph.md#56-确定性校验与剪环s5)
- **D3 的答前投影（API-01、WEB-05/09）**。`GET /courses/:id/quiz` 保留现有路径和 `usage/chapter`，返回的每项省略 `answerKey`、`explanation`、`numericTolerance`，前端可按 `nodeId` 筛选。后者包含显式及默认容差，防止通过默认公式还原答案绝对值。完整题留在服务端，提交 `{itemId, answer}` 后由 `/grade` 返回判分与解析。[§7.1](../examgraph.md#71-接口清单)
- **D3 的数值容差（ENGINE-09、AGENT-08、TRACK-02）**。显式绝对容差优先。缺省时在入库前填 `max(0.01, |标准答案| × 0.01)`，随后运行现有强化校验。标准答案为 0 时取 0.01，为 −200 时取 2；比较包含等号。[§5.11](../examgraph.md#511-题库分级与双通道校验s9) · [现有题型校验](../packages/schema/src/quiz.ts)

- **PPTX 抽取准确率（PARSE-03）**。在 200 张真实可见幻灯片上分别验精确率、召回率，两项均 ≥98%。每份课件另验计数偏差 <10%，人工计数为零的对照要求实际也为零。
- **解析失败页率（PARSE-11、TRACK-03）**。每个应处理的可见源页计一次。partial 单列，能交付该页有效内容则可用，无法交付才进入失败分子。正常空白页按成功计，CI 与可行性矩阵用同一分母。[§9.4](../examgraph.md#94-多课程可行性矩阵大部分课程能不能用)
- **ENGINE-02 口径裁决（2026-12-11，部分收口 D8）**：
  1. **未掌握阈值**：`p_v < p′` 且不在 `Done` 中（缺状态按 `pFloor`），与 `c_eff = 0`、`ΔE = 0` 的边界一致。
  2. **`pPost ≤ pFloor`**：引擎入口拒绝，返回告警并保留 `Done`，不排任何新增任务。
  3. **`softFactor` 与 1-swap 收益**：`discount` 模式下，节点 `u` 存在不在 `S ∪ H` 中且未掌握（且未因置信度门槛排除）的软先修时，增量得分乘 `1 − softDiscount`；`promote` 模式下系数恒为 1。1-swap 目标函数为 `S \ Done` 上经软先修折扣后的 `ΔE` 之和；`Done`、强制纳入与保底阶段加入的节点不可换出，改进量并列按 `(换出 id, 换入 id)` 升序。

### ENGINE-03/04/07/05 本轮 D8 裁决（2026-12-11，负责人确认）

1. 主线只含实际装箱且前置满足的节点。碎片回退按分数竞争最多 8 个冲刺位，溢出进暂缓；无实际入选主线时普通候选进暂缓，自检失败节点优先进冲刺。
2. 调用方传入锁定/今日已开始原子任务，原样保留并先扣其所属日容量与净预算；锁定超出新预算时告警，剩余 ≤0 不新增。无预算自检失败不透支，优先冲刺。
3. I5 的 1% 基数为低预算计划 Ê。预算增加令此前不可行 forcedInclude 闭包变可行时豁免，须记录新增可行节点/闭包及两次 Ê。**后续负责人裁决**，I5 在本批作诊断，保留 1% 门槛、全部偏差、超限种子与最小反例，超限不阻断 ENGINE-05；其余六项仍强制 500 组零违例。真实反例为三孤立节点 a(50分钟/权重50)、b(60/40)、c(30/10)，p=.15、pPost=.85，预算 [50,30]→[65,45] 时主线 [a,c]→[a]，Ê57→50（下降12.2807%）。属于选择后碎片回退导致的已知算法限制。
4. 缺出题年份 decay=1；参考年份由调用方传入。空分布的有效可靠度=0 后重归一化，全部空时非空图均分、confidence=0 并告警。仅确认范围产生折扣。S7 无练习估时时练=读并告警，S9 有题后由调用方传练习估时重算。
5. 允许 `fast-check` 作为 ENGINE-05 测试开发依赖，固定 `4.11.0`（MIT），锁文件固定传递依赖 `pure-rand@8.4.2`（MIT）。新增本批纯函数导出由同一入口提供，沿用既有类型字段。

### MEDIA-04 D9 局部裁决（2026-12-13，负责人确认）

1. `compare` 只验「`nodes` 的 `group` 表示列、`edges` 必须为空」；C3 的孤立点规则对 `compare` 豁免，其余 kind 仍按拓扑验证。
2. `sequence` 的时间顺序来源由调用方传入 `timeOrder: string[]`（按讲义 outline 或原页块序）；未提供时该项记 unresolved，不判违规、不伪造顺序。

验收方另提两项非阻塞口径，当前实现为「`state` 不限多节点环」「`timeOrder` 提供但不完整记 C3 违规」，待负责人确认后同步规格。

### 已同步的跨模块口径

| 范围 | 交付时的分工与边界 |
|---|---|
| INFRA / SCHEMA / DB | 本地 SILO 提供 S3 接口，中文字形取位图证据。ADR-3 检查三个可移植包，含 fs/path。JSON Schema 用 Zod v4 即时导出比对，不可表示的跨字段语义留给运行时。D1 的类型/常量组合能用 JSON Schema 表达，须用正反例验证独立块和页内块。图表在 18 节点/30 边处仍合法。§3.8 列 16 张表，已裁决的两个复合主键写回规格。 |
| PARSE-05/07–11、AGENT-02 | 公式和图片先经注入的 vision 调用，T6 再验生产路由；真实图注质量仍需实跑。失配函数先用已知尺寸，真实转换在 PARSE-08。渲染失败只显示文本，比例失配显示整页和块列表，扫描页提示整页定位。PARSE-11 交付 8 行数据，TRACK-03 验 `/eval` 实际消费。 |
| ENGINE-01–11 | 零净预算保留 Done，范围外信号先乘 0.1 再归一化。微测 1/1 的计算值是 1.6/3，0.53 只用于显示。学习会话从原子任务派生，`Plan.sprint` 保留节点 ID。ENGINE-06 排在实际二次判定之后；固定种子验证输入与结果，性能单独计时。 |
| AGENT / API / WEB | §5.4 阶段表统一为 S1 解析、S2 切章、S3 抽取、S4 推边、S5 校验、S6 对齐、S7 权重、S8 讲义、S9 题库、S10 TTS、S11 图表、S12 结算。S5 检查 `hard ∪ soft` 的 DAG。S8 段级命中阈值 0.3，整篇覆盖率低于 0.6 才定向重写。S9 在 AGENT-08 有生产及盲验归属；T7 诊断用已有授权题，判分归服务端。API-01 提前承接 state、取题、判分及事件，API-03 承接计划与预览。 |
| WEB / MEDIA | §6.1 的 11 条路由含 `:jobId` 和 `:nodeId`。五个 tab 的加载、降级与实际音频/图表生成分阶段取证。TTS 失败仍能进入学习，音频分片最终失败走节点级降级。图表和音频路由分别由 AGENT-09、MEDIA-03 衔接。主线预生成属 L1，任意节点变体和多音色属 L2。 |
| TRACK / QA / GATE / OPS | TRACK-02 补同课 6–8 章、120–180 页的 PPTX/PDF 与解析等价性。公开题分摊、学习题、≥50 题的映射评估分开计数。T7 验真实图谱和微测，T9 验完成/自检/重排；默认档完整 DoD、逐课 12 分钟门槛、ILP、人工评估和删除另有归属。替身可证明流程，实测时延、质量和人工结果须有各自证据。 |

此次只调整已有 ID 的文档分工。PARSE-06 的阅读顺序列 T3，PARSE-11 的回归矩阵列 T4，ENGINE-06 的双基准列 T5。默认完整模式包含视觉转写/图注质量；压缩档可将模型增强延至 L1。最终 OPS 与 L1 完整门禁相连。原清单的 442 小时是原估算；S9、跨设备持久化、隐私及人工评估的补项尚未重估工时。TRACK-01 已归档的范围仍是样本和标注规范。

### ENGINE-10 自主裁决（2026-12-12）

负责人本次授权至少两轮开发、期间全部决策由开发 Agent 自行处理。本次范围依次为 ENGINE-10、ENGINE-06。ENGINE-10 所需的 D4/D9 局部口径已同步至 `examgraph.md` §4.11：显式反馈集合去重，完整节点估时归一化，无边关系负载为 0，force_off 优先，force_on 遵守硬预算并按分数/ID 竞争，optional 剩余额度与全低分不自动制图同时成立。图与音频队列按实际学习顺序去重，既有 Plan/PlanDesign 字段沿用。D4 的事件/视图持久化与 D9 的图形校验细节仍由对应 API/WEB/MEDIA 批次处理。

### AGENT-01/02 本轮批准与 D7 局部裁决（2026-12-12）

负责人确认本轮范围及必要依赖与增量导出。AGENT-02 的 `p-limit@3.1.0`、`zod@4.6.7`，API 的 docparse workspace 依赖获批。agent 提供 LLM/路由/预算/Step/编排公开契约，docparse 增量提供 `pptxImages`。新增依赖义务记录于 upstream-reuse。

图谱就绪与最终完成分离，只有 S12 结算写最终 done。checkpoint 与事件原子提交，已提交步骤复用，确认费用先于步骤输出单独持久化。同进程迟到供应商结果继续记账，worker 释放会话后通过池落账。进程中止且供应商尚未返回的未知扣费窗口仍需供应商幂等或账单核对。后续 SSE、讲义待就绪响应和音频分片读取归对应 feature，D7 下方保留余项。

LLM 路由由 `LLM_<FAST|REASONING|VERIFY|VISION>_<PRIMARY|FALLBACK>=provider:model` 注入。reasoning 默认 0.1，verify 默认 0.2，同模型显式温度冲突拒绝。核验不含答案提示仍由后续 AGENT-06 取证。关闭 worker 前调用 `settleUsage()` 观察尚未完成的用量写入，存储失败会阻断后续调用并显式抛出。

### TRACK-02 round 2 负责人裁决（2026-12-14，负责人确认）

1. **AC3 映射评测样本**：不采用「QuizItem 计入映射评测」口径；在原有 30 道公开模拟题基础上补 20 道团队自编模拟题（`exam-31`…`exam-50`，共 50 道不同 ExamQuestion，`examId: mock-2026`），逐题保存 gold 考点分摊、来源页与许可说明，见 `data/presets/tcpip-routing-2026/annotation/track02-mapping-eval.json`、`data/fixtures/annotation/track02-exam-round3-additions.json` 与 `license.md`。
2. **AC5 Round 1 凭据**：特批接受现状（类比 TRACK-01 round 2 的 AC5 凭据强度「接受现状」）。保留 46 条追溯到 Round 1 的边与既有仲裁记录；Round 1 缺独立声明、B 曾有条件查看过 Round 1 A 文件这一结构性缺口记为遗留，不再声称 Round 1 为完全独立双人标注。Round 3 提前暴露的 7 对继续排除于独立 κ 与入图依据之外。
3. **公开题来源标识**：50 道公开模拟题统一标为 `examId: mock-2026`，`license.md` 与 `annotation/README.md` 明示团队自编、非来源课件/真题。

### ENGINE-11 / AGENT-03 / MEDIA-01 本轮负责人裁决（2026-12-15，负责人确认）

1. **本轮范围**：确认 `ENGINE-11`、`AGENT-03`、`MEDIA-01`；授权真实 LLM 实跑（模型由开发 Agent 选择），`MEDIA-01` 不暂缓。
2. **AGENT-03 AC2 F1 评估口径**：现有 `pnpm eval:f1` 的节点匹配仅做 ID/归一化标题精确匹配，不能反映 S3 生成标题与金标措辞不同。负责人选择「页幅+标题贪心配对」：同 docId 且 pageSpan 有交叠的预测/金标节点，按标题归一化词元 Jaccard 与页幅重叠度各 0.5 加权排序，贪心一对一配对；将配对映射写入评估输入后用现有 `pnpm eval:f1` 计算，不修改 TRACK-02 代码；配对规则与映射必须可复现并记录。
3. **MEDIA-01 本轮口径**：接受「仅验火山引擎」，Azure 适配留后续批次；真实合成接口按负责人指示使用火山方舟 Ark `https://ark.cn-beijing.volces.com/api/v3/contents/generations`（Bearer `ARK_API_KEY`，模型 `doubao-seed-audio-1-5-261128`，`output_format=mp3` 且 `include=["subtitles.jsonl"]` 字符级时间戳），密钥只经本地 `.env.local` 的 `ARK_API_KEY` 注入、不入库不打印；`<break time="400ms"/>` 通过时间轴提示表达段间停顿，停顿时长须单列，缺时间戳不得伪造。

### AGENT-04 本轮负责人确认与验收口径（2026-12-15）

1. **本轮范围**：负责人确认仅实现 `AGENT-04`（T6，8h，S4 先修依赖推理）；授权本轮使用环境中的 DashScope 凭据做真实 LLM 实跑，模型由开发 Agent 选择，密钥从环境变量 `DASHSCOPE_API_KEY` 读取、不打印不入库。
2. **AC1 评估口径**：采用 gold-input 口径——以 TRACK-02 主金标 50 个节点及章节目录作为 S4 输入，仅用 S4 输出边替换金标边后交 `pnpm eval:f1 --type hard`。S3 预测节点输入不纳入 AC1（`pnpm agent04:gold --with-s3` 仅作管线联调参考，受 AGENT-03 节点配对与节点噪声影响）。
3. **`eval:f1` 增量参数**：`packages/eval/src/cli.ts` 新增可选 `--type hard|soft|allEdges`，不传时保持原有完整输出与退出码，非法值退出 2；不修改既有 schema、API 或公开导出契约。
4. **真实实跑与观察**：默认模型 `qwen3.8-flash`（DashScope 兼容端点，`DASHSCOPE_REASONING_MODEL` 可覆盖，对 qwen3/4 注入 `enable_thinking:false`）。非阻塞观察：真实 LLM 输出存在随机性；后续调整 S4 提示词、模型、`S4_CROSS_CHAPTER_TOP_K` 或阈值时需重跑 AC1–AC4 并关注 hard F1 相对 0.65 的余量。

### AGENT-05 本轮负责人裁决（2026-12-15，负责人确认）

1. **本轮范围**：负责人确认仅实现 `AGENT-05`（T6，7h，S5 确定性校验与剪环）；纯代码阶段，无真实 LLM 实跑。
2. **D8 同向重边优先级**：§5.6 同时写「保留置信度更高者」与「`hard > soft > related`」，负责人裁决**置信度优先**——同向重边先保留 `confidence` 更高者；`confidence` 相同再按 `hard > soft > related`；仍相同按 `why` 长度降序、`why` 字典序、边 `id` 升序确定性决胜。D8 余下仅 ILP 对照。
3. **实现与验收口径**：近重复标题门槛为同章、NFKC/去空白/小写归一后 Levenshtein 距离 ≤2 且相似度 ≥0.88；页码闭区间 IoU 严格 >0.7（独立条件不额外限同章）。回退降权系数 0.8：带 `weight` 的节点直接降低 `weight.confidence`（clamp [0,1]，同合并组取组内最小），无 `weight` 的 S3 节点通过 `confidenceAdjustments` 记录因子供 S7 消费。剪环优先级排序键为 soft 先于 hard → 同类型 confidence 升序 → 跨章且逆页码优先 → 边 id 升序；跨章逆页码按同文档 `source.pageSpan.from > target.pageSpan.from`（再比 to），跨文档按章节顺序/doc 顺序兜底。

### AGENT-06 自主实现与验收口径（2026-12-15，开发 Agent 自主决策）

负责人本阶段授权全部决策由开发 Agent 执行，本轮范围依次推进 ≥4 个 feature；AGENT-06 的口径记录如下：

1. **题干切分与分值**：`splitExamQuestions` 确定性支持 `1.`/`2、`/`3)`/`第4题`/`Q5:`/`(6)` 等编号、无编号空行或问句行切分；括号/“N 分”/“N points”/“分值：N”提取 `totalScore`（缺省 1）并从题干移除；题型按判断/选择/计算关键词识别，缺省 `short_answer`。
2. **考点分摊**：`s6_exam_v1.md` 以 reasoning 模型输出 1–3 个节点分摊；`normalizeExamAllocations` 过滤未知节点与非正 share、合并重复节点（share 求和、confidence 取最大）、按 share 降序截断至多 3 个，并用最大余数法按 1e-6 精度归一到 1（保证 share 和最大偏差 < 1e-9）。模型连续失败/空分摊时按节点标题与术语词面兜底（confidence ≤0.7），仍无匹配则丢弃并告警。
3. **范围对齐**：`s6_scope_v1.md` 区分 `in`/`key`；模型输出后仍由确定性否定守卫按分句排除明确否定项（不考/不要求/不在范围/除…外/not tested/excluded 等），模型失败时按同一否定规则做词面兜底。作业对齐为确定性标题/术语匹配（最多 3 节点），不调用模型。
4. **跳过与置信度**：三类信号均无有效结果时 `skipped=true`、`degraded=true`、`overallConfidence=low` 且不调用模型；有信号时按信号加权平均置信度（exam 0.8 / scope 1.0 / homework 固定 0.6×0.5）定 low/medium/high（≥0.75 high、≥0.5 medium）。范围文本明确否定节点会被排除并告警。
5. **验证**：`pnpm agent06:gold` 用真实模型对 TRACK-02 金标 50 题评测 Top-1/Top-3，AC1 随机 50 题同时给出最大偏差；验收报告见 `qa_reports/AGENT-06-round1.md`（PASS）。

### AGENT-07 自主实现与验收口径（2026-12-15，开发 Agent 自主决策）

1. **S7 权重与发布**：`assembleCourseGraph` 校验空节点后调用 ENGINE-07 `fuseWeights`（显式 `referenceYear`）与 `estimateDuration`，消费 S5 `confidenceAdjustments`（经 `mergeGroups` 映射到主节点，因子相乘并 clamp），可选练习估时入参重算 `0.6×读+0.4×练`，无练习时回退阅读并汇总 `PRACTICE_ESTIMATE_UNAVAILABLE` 告警；发布图经 `CourseGraphSchema.parse` 校验并保留 `pipeline` 元信息。
2. **S7 预算熔断**：`runS7Pipeline` 在 S6 任何模型调用抛 `TOKEN_BUDGET_EXCEEDED` 后立即停止后续底层模型调用（S6 以 `concurrency: 1` 运行），丢弃未完成 S6 信号并告警，仍执行纯代码 S5/S7 并以大纲兜底发布合法图谱；无节点或全部节点待补时返回失败且不发布图谱。输入 `scopeConfirmed` 由调用方（API-01/编排）显式传入，省略时按 `scope.length > 0` 宽松默认（非阻塞观察，后续调用方不得依赖缺省值）。
3. **S12 结算**：用量账本按阶段汇总，`cacheHit=true` 不计入 Token/字符但计入缓存命中次数，重试行全部计入；仅清理 `tmp/jobs/<jobId>/` 前缀临时对象，校验 jobId 防路径穿越，清理后发出唯一最终 `done` 事件（D7 局部裁决：S7 发布图谱但不发 `done`，S12 为最终 done）。数据库/管线接线由 API 批次（API-01/API-02）承接，对账口径沿用现有 `queue.ts` 的 `S12` checkpoint 完成标记。
4. **验证**：新增单测 16 条（S7 权重 6、S7 装配 7、S12 结算 3），开发方 17 个守卫变异全部被拦截；验收报告见 `qa_reports/AGENT-07-round1.md`（PASS）。

### API-01 自主实现与验收口径（2026-12-15，开发 Agent 自主决策）

负责人本阶段授权全部决策由开发 Agent 执行；API-01 涉及的 D2/D3/D4/D5/D7 口径记录如下（对外契约，供 T7 与后续 API 批次消费）：

1. **登录来源与身份边界（D4/D5）**：除根 `/health` 与签名文件读取外，`/api/v1` 路由统一要求 `Authorization: Bearer <subject>`；subject 为 `[A-Za-z0-9._:-]{1,128}`，首次请求惰性创建 `users` 行；缺失/非法返回 401 `UNAUTHORIZED`（统一错误体）。本地不校验 JWT 签名，生产接入身份提供方时以 subject 映射用户 id。课程列表 `GET /api/v1/courses` 返回 `{ courses: [{ id, name, status, createdAt }] }`，仅当前账号。
2. **完整载荷事实源（D5）**：迁移 `0001_api01.sql` 新增 `api` schema：`course_graphs`（完整 `CourseGraph`）、`user_study_state`（完整 `UserStudyState`）、`quiz_payloads`（完整 `QuizItem`，`quiz_items` 关系索引保持不变）、`document_meta`（`scanned`、上传校验 `diagnostics`）、`monthly_usage`（UTC 月 tokens/chars）；16 张公开表结构不变，仅 `doc_kind` 枚举增 `image`。`GET /courses/:id/graph` 读 `api.course_graphs`，`?chapter=` 过滤该章节点/涉及边及信号；`GET /doc-pages?docId=&page=` 读 `doc_pages.layout`；`GET /pages/:docId/:page.png` 读对象存储 `pageBitmapKey` 并以 `image/webp` 返回。
3. **上传与签名 URL（D2-2/D2-4/D2-5/D3）**：`POST /courses/:id/documents` 为 multipart，文本字段 `kind`（`pdf|pptx|image`）、可选 `scanned`（兼容 `isScanned`，布尔）与单文件 `file`；单文件上限 200 MB（恰等受理、多一字节 413），≤ 8 MB 同步格式校验：`.ppt`/OLE2/坏包 415 `UNSUPPORTED_FORMAT`，坏 PDF 422 `PARSE_FAILED`，可恢复降级/局部坏页仍 202（`documents.parse_status=degraded`，诊断入 `api.document_meta.diagnostics`）。PDF 上传响应附带相对路径 `uploadUrl`（`/api/v1/files/<token>`），5 分钟有效、HMAC 校验、无需 Bearer 即可读取；无效/过期 401。
4. **状态写入/读回（D4）**：`POST /courses/:id/state` 接受 `UserStudyState` 增量补丁（字段均可选；`nodeStates`/`progress`/`edits` 子记录按键合并、`addedEdges` 按 id 合并、`done`/`forcedInclude` 去重并集、`dailyBudget` 按 date 合并排序、`params` 浅合并、`target` 覆盖）；返回 200 合并后的完整状态并持久化 `api.user_study_state`，同时把课程内已知节点的 `nodeStates` upsert 到 `public.user_node_state`。`GET /courses/:id/state` 读回完整状态，未写入过返回默认（`schemaVersion=2`、`target=80`、空集合）；跨设备/新实例读回一致。
5. **取题与判分（D3）**：`GET /courses/:id/quiz?usage=&chapter=&nodeId=` 返回 JSON 数组，每项为 `QuizItem` 答前投影，省略 `answerKey`、`explanation`、`numericTolerance`（含默认容差），保留 `usage`/`chapterId`/`nodeId` 等；仅本课程题目，缺题返回 `[]`（前端进入手动初始化说明）。`POST /grade` `{ itemId, answer }` 仅可判本人课程题目，服务端读 `api.quiz_payloads` 完整题、按 §5.11 补齐默认容差并调用 ENGINE-09，返回 `{ correct, explanation }`。
6. **任务、SSE 与取消（§5.1/§7.2/D7）**：`POST /courses/:id/ingest` 接受可选 `examsText/scopeText/homeworkText`，创建 `jobs(kind=graph,status=queued,checkpoint.inputs)` 并返回 202 `{ jobId }`；S1–S12 执行接线由后续管线批次（API-02/QA-01）承接，本批提供 `jobRunner` 注入钩子，不自动伪造事件。`GET /jobs/:jobId/events` 仅读 `job_events`（按 `seq`），先经 Zod 校验再推送，未知/畸形事件跳过；`Last-Event-ID` 无效 400，缺省按 0 全量重放，只补发游标之后；空闲 15 秒 `: ping` 注释心跳不占序号；跨账号 404。`DELETE /jobs/:jobId` 将未完成/未失败/未取消任务置 `cancelled`，返回 204。
7. **限流、配额与 RLS（§7.3/§8.2）**：进程内滑动窗口按用户：`POST /courses` 5 次/24h、`POST /courses/:id/ingest` 3 次/1h、其余 60 次/分；超限 429 `RATE_LIMITED`（`details.retryAfterSeconds` + `Retry-After`）。月额度在 ingest 入口读取 `api.monthly_usage`（UTC 月），Token 超限 422 `TOKEN_BUDGET_EXCEEDED`、TTS 字符超限 422 `TTS_BUDGET_EXCEEDED`，`details` 含 `kind/used/limit/resetsAt` 且 message 含恢复时间；额度由环境变量 `MONTHLY_TOKEN_QUOTA`/`MONTHLY_TTS_CHAR_QUOTA` 注入。所有业务查询在事务内 `SET LOCAL ROLE examgraph_app` + `app.user_id`，迁移启用 16 张公开表 + 5 张 API 表的 RLS；`api.current_user_id()` 读取 `app.user_id`，未设置/跨账号不可见。pino 默认 redact 凭据与文本字段，代码只记录错误码/名称，不记录请求正文。签名 URL 密钥取 `FILE_URL_SECRET`（未设置时进程内随机）。

### API-03 自主实现与验收口径（2026-12-15，开发 Agent 自主决策）

1. **计算接口**：`POST /api/v1/courses/:id/plan` 请求体（严格对象，未知字段 400）必填 `state`（完整 `UserStudyState`）、`params`（完整 `PlanParams`），可选 `lockedTasks`（`PlanTask[]`）、`selfcheckFailed`/`misunderstood`（节点 id 数组）、`today`（`YYYY-MM-DD`，须为真实日历日期）。`state.courseId` 必须等于路径否则 400 `INVALID_PAYLOAD`；课程不存在/不属于当前用户或 `api.course_graphs` 无该课程图谱返回 404。返回 200 `Plan`（经 `PlanSchema` 校验）。编辑后成环返回 400 `INVALID_PAYLOAD`，`details={reason:'cycle',cycle:string[]}`（闭合环路径含首尾同名节点）。未知/重复 `lockedTasks`、反馈含不在图谱中的节点 id 均 400 且不产生写入。
2. **计算与二次判定**：有效图由 `previewUserEdits(graph, state.edits, {softMode: params.softMode})` 得到；`planSchedule` 接收有效图、`state.nodeStates`/`done`/`dailyBudget`、`params`、`forcedInclude` 与 `selfcheckFailed`（`budgetRemaining=0`），返回值经资产快照补全后交给 `designPlan(..., selfcheckFailed, misunderstood)`；`designPlan` 的 judgments/diagramQueue/audioQueue 与任务 modes 按 ENGINE-10 产出。
3. **资产快照**：任务节点在 `public.lectures` 有 `verified` → `lectureStatus='ready'`、`degraded` → `'degraded'`、`draft`/无记录 → `'pending'`；`public.audio_assets` 存在记录 → `audioStatus='ready'`，否则交给 `designPlan` 按推荐 `modes` 给 `pending`/`none`。显式锁定任务（及隐式锁定任务）已有的 `lectureStatus`/`audioStatus` 原样保留。
4. **锁定**：
   - 显式：`lockedTasks` 校验节点属于图谱、任务 id 唯一后传给 `planSchedule(lockedTasks)`；即使所选日容量不足也原样保留。
   - 隐式（省略 `lockedTasks`）：已开始节点集合 = 当日 UTC 日期（可按 `today` 覆盖）`learning_events` 中去重 nodeId ∪ `state.progress` 键，再排除 `state.done`；候选任务 = 最近一份已保存计划的任务 ∪ 本次基础排期任务（按基础排期任务顺序稳定排序、按任务 id 去重），筛出节点在已开始集合且在图谱中的任务；若结果非空，则以这些任务作为 `lockedTasks` 重新排期。`state.done` 节点即使有事件/进度也不会被锁定或进入主线。
5. **反馈集合**：`api.plan_feedback` 按 `(user_id, course_id, node_id, kind)` 持久化当前有效集合（`kind` ∈ `selfcheck_failed|misunderstood`）。请求传入 `selfcheckFailed`/`misunderstood` 即替换该 kind 的集合（同请求重复 id 去重；`[]` 清空；省略则沿用已存集合并过滤掉不在当前图谱的 id）；每类命中每节点由 ENGINE-10 贡献 0.25 penalty。dry-run 中传入反馈仅用于本次预览，不写库。
6. **持久化与历史**：仅 `POST .../plan` 在单事务内写：完整 `state` upsert 到 `api.user_study_state` 并把课程已知节点的 `nodeStates` upsert 到 `public.user_node_state`；反馈变更；删除该课程旧 `public.diagram_judgments` 后写入本次 judgments（仅 `public.nodes` 中存在节点；`required = diagram === 'required'`）；插入 `public.plans(id='p_<uuid>', params, payload=完整 Plan, engine_version='@examgraph/engine@0.1.0', created_at=clock_timestamp())`，再删除每 `(user_id, course_id)` 按 `created_at desc, id desc` 排名第 20 之后的行（另一门课程/其他用户历史不受影响）。
7. **dry-run**：`POST /api/v1/courses/:id/plan/dry-run` 请求体（严格对象）必填 `edit`（`UserEdits` 部分叠加层，各子记录按 key 或 id 合并到基础 edits，`forcedInclude` 去重并集），可选 `state`、`params`、`lockedTasks`、`selfcheckFailed`、`misunderstood`、`today`。基础状态取 `state`，否则读 `api.user_study_state`，再否则默认状态（`target=80` 空集合）；未传 `params` 时由 `state.params` 叠加默认参数并按 `target` 推导预设（60→`pPost=0.7,margin=5`；80→`0.85,0`；90→`0.92,0`）。计算流程、反馈/校验/环检测与 plan 相同，返回 `{...Plan, dryRun: true}`。该接口不写任何存储（`plans`/`api.user_study_state`/`public.user_node_state`/`diagram_judgments`/`api.plan_feedback`/`jobs`/`job_events` 均不变），也不创建任务队列事件。
8. **迁移与边界**：`0002_api03.sql` 仅新增 `api.plan_feedback` 表及其 owner+课程归属 RLS 策略与 `examgraph_app` 授权；16 张公开表结构、`packages/schema` 字段与导出均未改动。

### WEB-02 / WEB-04 本轮负责人裁决（2026-12-18，负责人确认）

1. **本轮范围**：负责人确认 `WEB-02`（T7，6h）→ `WEB-04`（T7，4h），两项同批交付并独立验收。
2. **D4（WEB-04 部分）**：在 `UserStudyState` 增加可选字段 `examDate?: string`（`YYYY-MM-DD`，须为真实日历日期）与 `scopeText?: string`，复用 API-01 `GET/POST /api/v1/courses/:id/state` 增量写入与读回；补丁省略字段保留旧值、传 `null` 清除；同步 `examgraph.md` §3.7 与 JSON Schema 导出。D4 其余部分（五视图持久化、反馈事件、范围更新触发等）仍按待裁决表留待对应批次。
3. **WEB-02 课程详情署名**：§6.1 无课程详情路由、课程列表接口无预置课许可元数据，且清单暂无预置课生产项；负责人同意本轮不新增该页面，将「课程详情底部许可署名」留给预置课批次或后续 API 扩展（不影响 WEB-02 AC1–AC4）。
4. **本机端口**：Windows 本机动态端口排除范围覆盖 5102–5801，原 `5173/5174` 启动 EACCES，`5432` 亦可能被排除；Playwright e2e 与 mock 服务改用 `4273/4274`，Vite 代理支持 `VITE_API_PROXY` 指向真实 API。Postgres 可用 `POSTGRES_PORT=15432 docker compose up -d postgres` 暴露到 `15432`，API/队列集成测试支持以 `EXAMGRAPH_TEST_DATABASE_URL` 环境变量覆盖 `.env.example` 连接串（如 `EXAMGRAPH_TEST_DATABASE_URL=postgresql://examgraph:examgraph_dev@localhost:15432/examgraph EXAMGRAPH_PG_TEST=1 pnpm verify`；不要改全局 `DATABASE_URL`，`db.test.ts` 依赖其未设置）。

### WEB-03 / WEB-05 本轮负责人裁决（2026-12-18，负责人确认）

1. **本轮范围**：负责人确认 `WEB-03`（T7，6h）→ `WEB-05`（T7，6h），两项同批交付并独立验收。
2. **D7（WEB-03 部分）**：按既有 API-01 契约实现导入进度页：刷新或清空页面内存时不带 `Last-Event-ID` 从 seq 0 全量重放；页内断线重连带 `Last-Event-ID` 增量续跑；收到 `done` 后请求 `GET /api/v1/courses/:id/graph` 将预览对齐到最终 S5 去重图谱；Token 取最新 checkpoint `usage.prompt+completion` 并以 `done.cost.tokens` 为准，字符取 `done.cost.chars`（可选 checkpoint `usage.chars`）；预算百分比按 API-01 默认月额度常量 `5_000_000` Token / `200_000` 字符；失败态重试从 seq 0 重新订阅并清错；IndexedDB 不得充当 `job_events` 重放源。D7 其余部分仍按待裁决表留待后续批次。
3. **WEB-05 AC1 人工计时凭据**：round 1 因缺人工计时记录 FAIL，round 2 机器部分与 AC2/AC3 通过但各章耗时时长记录自相矛盾 FAIL；声明人 GLQ 更正为 `ch1=1m23s, ch2=1m10s, ch3=1m12s`（合计 3m45s，与总耗时 `3m45s`、UI 读数 `3:45` 一致）。负责人 2026-12-18 人工核验 `data/reports/web05-human-trial-2026-12-18.md` 后授权 AC1 判 PASS 并归档；保留 round 1/2 FAIL 报告及历史判定，不修改源码/断言。非阻塞口径：每章 2–3 题由 S9/AGENT-08 生产或展示筛选归属待后续明确；S9 若在 `checkpoint.payload` 携带完整 `QuizItem` 须投影去敏感字段并复验 AC3。

### WEB-06 / AGENT-08 本轮负责人裁决与实现口径（2026-12-21，负责人确认“全部同意，按建议执行”）

1. **本轮范围与授权**：负责人确认本轮 `WEB-06`（T8，8h）→ `AGENT-08`（T8，10h）同批交付并独立验收；授权 `AGENT-08` 使用环境中的 `DASHSCOPE_API_KEY` 实跑真实模型（DashScope 兼容端点 `qwen3.8-flash`，密钥不打印不入库）。
2. **D10 降级形状（AGENT-08）**：不修改共享 `Lecture` schema 的硬基数（3–6 段、2–4 误区、3 自问）；`degraded` 原文大纲同样必须通过 `LectureSchema`。短源页通过按句/分句/词切分补足 3 段，每段仍引用真实源块；段术语集合为空时分母按 0 处理并视为未锚定（保守口径）；手动编辑保存留给对应 WEB 批次，不在本批扩展接口。
3. **S8/S9 与 D8 衔接**：S8 只生成与校验讲义，不以题量直接回写估时；S9 产出真实题量后由后续调用方传入练习估时重算（沿用 ENGINE-07 已有 `practice` 入参，不新增共享字段）；L0 缺题时输出单列 `openSelfChecks` 且 `scoring='unscored'`，明确不判分。
4. **S8 口径**：第 1 轮 reasoning 模型产出；纯代码清洗 Markdown、校验合法证据并计算 `sourceCoverage`（J≥0.3 有依据；整篇 <0.6 仅对未锚定段定向重写一次，达标段逐字段保持不变）；重写后仍 <0.6 或模型失败标 `status='degraded'`；模型不可用、`TOKEN_BUDGET_EXCEEDED` 或 `budgetExhausted` 时降级为原文大纲。计算/推导型节点必须带合法 `workedExample`，首轮缺失时定向补全一次。
5. **S9 口径**：人工题 `human_verified`、参数化模板 `template_generated`（仅 `calculation|derivation` 节点；CIDR 仅匹配点分四段 IPv4/前缀或 `IPv4|CIDR|prefix|subnet|子网|前缀|掩码` 邻近且 `/` 前非数字的模式，避免日期/分数误触发；含 CIDR 可用主机数与二进制转十进制模板）、AI 通道 A 出题 + 通道 B 隐藏答案/解析/容差盲答一致才入库 `ai_dual_verified`；不一致题不入库并降级开放自检；`numeric_fill` 入库前补齐 `max(0.01, |answerKey|×0.01)` 并过 `QuizItemValidatedSchema`；证据必须引用原页真实 page+block；正常模式每个主线节点 ≥1 道客观题。
6. **WEB-06 口径**：加载时用 `GET state` + `GET graph` 后调用 `POST /plan` 重算，参数按 API-03 `paramsFromState` 口径从 state 推导；不可达快捷入口「增加每日时长」每条预算 +30 分钟（无预算补今天 30 分钟）、「降低目标分」90→80→60 并同步 `pPost/margin`，均先 `POST state` 再 `POST /plan`；变动横幅按旧/新 `Plan.tasks` 计算新增、顺延（day/minutes/kind 变化）、移出并列出 task id、天数与耗时；同日连续 ≥3 个 core 且合计 ≥45 分钟合并为学习会话，仍保留每张卡片节点入口；自检提示「开始自检」路由 `/c/:id/learn/:nodeId?selfcheck=1`、「先跳过」关闭；卡片 `data-locked` 依据 `state.progress`（排除 done）并保留 API 返回的锁定任务。

### MEDIA-02 / WEB-14 / WEB-10 本轮负责人裁决与实现口径（2026-12-21，负责人确认“同意，请执行”）

1. **本轮范围与依赖批准**：负责人确认本轮 `MEDIA-02`（T10，5h）、`WEB-14`（T11，5h）、`WEB-10`（T9，8h）同批交付；批准在 `apps/web` 引入 `@vue-flow/core@1.48.2`（MIT）与 `elkjs@0.12.2`（EPL-2.0 OR GPL-3.0-or-later，未修改发布包使用），版本、传递依赖、Node 下限与许可义务见 `docs/upstream-reuse.md`。`GATE-01` 因生产 S1–S7 管线接线缺失与 D11 未决、`API-02` 因 D7/D10 接口口径及 S1–S12 接线范围待定、`AGENT-09` 因 D9 未决、`API-04` 因 D6 未决均不纳入本轮。
2. **MEDIA-02 口径**：纯规则确定性口播稿，顺序为引导语 → tldr → outline → workedExample.steps → pitfalls → memoryHook，段间 400ms `<break>`；去 Markdown 保留数学/术语/正文；优先 `LectureSection.speech`，公式引用原块时可取 `DocBlock.speech`，均缺失时按已知 LaTeX 与语境规则转口语（含 ASCII 运算符、标识符连字符/下划线词分隔、CIDR/端口斜杠、截断 MAC、范围连字符、转义下划线与十六进制前缀等）；不插入序号词，不拼入原页备注；口播稿独立于音频，字符预算统计口播正文码点数。
3. **WEB-14 口径**：复用既有 `GET state/graph`、`POST state`、`POST plan` 与 `POST plan/dry-run`，不新增 API/schema；三档来自 `Plan.tasks`/`sprint`/`defer`；预览与确认共用同一份 `summarizeInclusion`（耗时净增量、被挤出任务及扣分、目标分差与预计分变化）；确认时先写 `edits.forcedInclude` 再重算；取消只关闭模态框且不发 `/state` 或 `/plan` 写请求；暂缓原因映射 `low_ratio`/`long_chain`/`low_signal`。
4. **WEB-10 口径**：Vue Flow + elkjs layered/RIGHT；首屏先渲染同步兜底布局，异步 ELK 坐标落地且用户未手动平移/缩放时执行 `fitView`，`min-zoom` 设为 0.02 保证 50/80 节点均可见可点击；章级聚合 `W_C=Σw_v`、`P_C=Σw_v·p_v/W_C`、跨章硬边计数；点击节点高亮上游 hard∪soft 传递先修链与下游直接解锁，related 不参与；章级/节级切换与下钻保留选中态；未测掌握度默认 0.15（与引擎 `pFloor` 对齐）。

### API-02 / WEB-11 本轮负责人裁决与实现口径（2026-12-21，负责人确认“确认，请执行”）

1. **本轮范围与授权**：负责人确认 `API-02`（T8，4h）→ `WEB-11`（T9，6h）同批交付并独立验收；授权使用本机 `DASHSCOPE_API_KEY`（`qwen3.8-flash`）实跑 `API-02` AC1 计时验证（密钥不打印不入库）。`GATE-01`（S1–S7 生产管线接线缺失 + `D11`）、`MEDIA-03`/`API-04`（`D6`）、`AGENT-09`（`D9`）暂不纳入本轮。
2. **D7/D10（API-02 口径）**：`GET /api/v1/courses/:id/lectures/:nodeId` 已就绪（含 `degraded`）返回 `200 Lecture`，未就绪立即返回 `202 { status: 'pending' | 'queued' | 'running', jobId? }`，跨账号/节点不存在 `404`；无 `Plan` 时按 `node.weight.value` 降序（hard∪soft 拓扑序/章序/ID 平手决胜）选首批 5 节点（前 3 优先、默认并发 3）；`POST .../rewrite` 经 `pg_advisory_xact_lock` 做同节点原子在途去重（仅限 `task='lecture_rewrite'`）；月度 Token 配额耗尽返回 `422 TOKEN_BUDGET_EXCEEDED`；不新增讲义手动编辑 PATCH 接口；暂不扩入 S1–S7 生产管线接线。
3. **D4（WEB-11 口径）**：完整模式交付四种已有边操作（确认 / 切硬软 / 反向 / 删除）+ 新增先修边；原图边同一 `edgeId` 最新操作覆盖前值，`addedEdges` 直接更新/移除（删除新增边时经全量 `state` 调 `dry-run`，提交均走 `POST /plan` 全量写回 `state`）；提交前重拉 `GET /state` 比对 `edits` 基线哈希，冲突拒绝覆盖并刷新基线；成环拒绝不落库且 Toast 与内联告警含完整环路径；不改动现有 API / schema 契约（仅在 `apps/web/src/api/client.ts` 的 `dryRunPlan` 增加可选 `{ silentError }`）。

### WEB-07 本轮负责人裁决与实现口径（2026-12-21 / 2026-12-22，负责人确认）

1. **D4 五视图持久化（方案 A）**：在 `packages/schema/src/user.ts` 新增 `LearnViewSchema = z.enum(['lecture', 'listen', 'diagram', 'source', 'practice'])`，并在 `NodeProgressSchema` 增加可选 `view?: LearnView`，保持 `mode: LearnModeSchema` 必填（`source` 写入 `mode='read'`），不改动 DB `learn_mode` 枚举。恢复优先读 `view`，缺省按 `mode` 回退（`read`/`recall` → `lecture`、`listen` → `listen`、`visual` → `diagram`、`practice` → `practice`）。已同步 `examgraph.md` §3.7 与 `packages/schema/schemas/UserStudyState.json`。
2. **D4「我哪里没懂」跨会话契约（方案 A，2026-12-22 确认）**：在 `API-03` 的 `POST /api/v1/courses/:id/plan` 与 `/plan/dry-run`（`apps/api/src/routes/plans.ts`）新增可选向后兼容 `addMisunderstood?: string[]`，校验 nodeId 属于图谱后与库内 `api.plan_feedback(kind='misunderstood')` 求并集去重写入，不删除历史行；原 `misunderstood` 全量替换语义保留不变。`Learn.vue` 改为提交 `addMisunderstood: [nodeId.value]`。
3. **限流阈值**：保持 `RATE_LIMIT_GENERAL = 60/min` 不变，客户端采用课程级 `plan`/404 `/audio`·`/diagrams`/`docPage`/`quiz` 缓存、组件挂载期内 `prev`/`next` 复用 `graph`/`state`（重入 `/learn` 刷新）与 3s 合并 `POST /events`；注 `WEB-12/13` 上线前须将 404 媒体缓存细化为 `nodeId` 粒度，并按 `qa_reports/WEB-07-round2.md` §五消除 `navigateNode`/`watch` 双重 `POST /state`。
4. **§8.3 AI 讲解开关**：在 `apps/web/src/settings.ts` 本地持久化 `aiExplainEnabled?: boolean`（默认 `true`），`acknowledgePrivacy()` 保留既有 `aiExplainEnabled`，`SettingsView.vue` 提供开关。关闭时隐藏 `讲义/听讲/图表` 仅留 `原页/练习`（`read/listen/visual/recall → source`、`practice → practice`），且未主动交互的被动查看不覆盖原已保存的 AI `view`。
5. **边界与产物**：`Learn.vue` 为主视图，`LearnView.vue` 为薄包装保留 `route-view`/`route-params`；真实音频播放、图表画布、PDF.js 证据高亮与完整练测分属 `WEB-12/13/15/09`。

### WEB-08 / WEB-09 本轮负责人裁决与实现口径（2026-12-22，负责人确认）

1. **依赖门禁（`katex@0.19.1`）**：批准将锁文件已有的 `katex@0.19.1`（MIT）升为 `apps/web` 运行时依赖，不改 Node 下限，同步登记 `docs/upstream-reuse.md`。调用参数固定 `{ throwOnError: true, strict: 'ignore', trust: false }`，非法 LaTeX 安全降级原文且零 `console.error`。
2. **D4/D10（`WEB-08` 口径）**：不修改 `LearnEventActionSchema` 与 DB `learn_event_action` 枚举；「我哪里没懂」继续以 `api.plan_feedback`（`addMisunderstood`）为事实源（`WEB-08 AC3` 按 `api.plan_feedback` 与 `design.judgments.factors.penalty` 核验）。`GET /api/v1/courses/:id/lectures/:nodeId` 返回 `Last-Modified` 头回传 `public.lectures.updated_at`（不改 `Lecture` schema）；缺失时界面显示「生成时间未记录」。低覆盖讲义手动编辑 PATCH 仍暂缓。
3. **跨会话自检失败（`WEB-09` 口径）**：在 `API-03` `apps/api/src/routes/plans.ts` 对称新增可选向后兼容 `addSelfcheckFailed?: string[]`（并集去重写入 `api.plan_feedback(kind='selfcheck_failed')`，不删其他节点历史）；由于 `POST /state` 的 `done` 为并集，自检失败经 `POST /plan` 全量写回移除 `done` 的 `state` 并触发重排；自检通过经 `POST /state` 写 `p ← max(p, 0.85)`；随堂题单次 `GET /quiz?nodeId=...` 按 `usage` 过滤以守住 `60/min` 限流；L0 开放自检单列「不判分」。
4. **`WEB-07` P2 去重闭环**：`Learn.vue` 增加 `persistedBeforeRouteKey` 消除 `navigateNode` 与 `watch` 的重复 `POST /state`（`persistProgress` 仅合并目标节点进度防止迟到覆盖），真实栈 10 节点 + 10 次切 tab 降至 `55/60`、`count429=0`、`maxPostStatePerNav=1`。

### GATE-02 / AGENT-08（round 3–4）裁决、实现口径与观察项（2026-12-22 / 2026-12-23）

1. **已裁决口径（负责人确认）**：
   - **预置 `minutes` 对齐 `minChunk: 15`（方案 A）**：保留 `examgraph.md §4.5` `minChunk: 15`，按 `ENGINE-07` `estimateReadingMinutes(node)` 仅更新 `data/presets/tcpip-routing-2026/graph.json`（50 节点 `15–61`）与 `data/presets/public-health-surveillance/graph.json`（12 节点 `15–24`）的 `minutes`。
   - **保持 `RATE_LIMIT_GENERAL = 60/min` 与最小只读批量接口（方案 A）**：新增 `GET /api/v1/courses/:id/lectures`（RLS + `NOT_FOUND()`）与 `GET /api/v1/courses/:id/doc-pages?docId=...&pages=...`（上限 200、升序去重、兼容原单页 `?page=`），配套前端预取、900ms 视图防抖 + `pagehide` `keepalive: true`、`15_000ms` 事件批刷及显式 429 错误/重试 UI；真实栈 24 节点主线 4 视图遍历降至 39 次受限请求、`0×429`、`0` 违例。
   - **完成度与跨路由重排**：`Plan.vue` 与 `Learn.vue` 统一经 `computeCompleteMastery`（封装 `applyMasteryEvent`）写入 `done` + `nodeStates`（覆盖 `§4.8` 全 8 组边界）；维持 `expected.feasible` 全图理论可达定义；`Learn.vue` 自检失败重排的 `PlanDiff` 存入 `usePlanStore.lastDiff` 并在 `/plan` 详情行区分「提前 / 顺延 / 调整」；`resolveInitialView` 将 `?selfcheck=1`（`preferPractice`）提至最高优先级。
   - **画布标题与 PDF 抽屉生命周期**：`Aggregate.ts` 卡片高 `88 + weight * 0.24`（章级 `104`）并给标题行加 `flex-shrink: 0`，修复 3px 压缩问题；`EvidenceDrawer.vue` 改为关闭抽屉时仅取消渲染与 `ResizeObserver` 定时器、复用已加载 PDF doc/worker（单飞加载），仅在 URL 切换或 `onBeforeUnmount` 等待取消中渲染收敛后执行 `doc.destroy()`，彻底消除 WebWorker `Worker was terminated`（round 1–3 连续 3 轮 FAIL 已升级评估并在 round 4 验证闭环，未触发 `§11.2` 裁剪）。
   - **S8 中文讲义规范与降级均衡（`AGENT-08` `b2d3286`）**：`s8_v1.md` 与 `buildUserPrompt` 改为简体中文讲解（保留英文专业术语原词）；`s8-lecture.ts` 接受可选字段 `null`/`""`/`"   "`、`sanitizeFormula` 清洗换行/外层 `$...$`/`\text{...\mu...}`、移除 `buildDegradedOutlineUnits` 强制 flush 并补 `<20` 字符短组后，50/50 含中文、`meanSourceCoverage=0.8937`（`48 verified / 2 degraded`）、60 条公式 KaTeX 零失败、真实 PPTX 全量降级 `totalRealShort=0`（`n-ecmp` `[514, 254, 732]`）。
2. **非阻断观察项留痕（未在本轮改动）**：
   - `AGENT-08` AC1：`gold-report.json` 记录 `meanSourceCoverage=0.8927`，因 `n-distance-vector` 与 `n-vlsm` 后续单节点刷新，`lectures.json` 重算为 `0.8937`（均 `≥0.75`，`recomputeMismatches=[]`）。
   - `AGENT-08` AC4（P2）：合成恰好 3 个非空块且含短标签（如 `[88 字, "R2", 647 字]`）会落入 `s8-lecture.ts:485-493` 的 `<= 3` 分支（主金标 50 节点 `0/50` 命中）。
   - `apps/api/src/routes/courses.ts:366`（P3）：`pages=1,,2` 会静默过滤空 token 返回 `200 [1,2]` 而非 `400`。
   - `EvidenceDrawer.vue`（P3，round 4 报告 §三）：① line 434 `renderedPageNumber === null` 提前返回未清旧 `<canvas>` 像素；② line 135 `evidenceOptions` 将 `props.evidence` 置首会导致点击 pill 后顺序跳位；③ line 380 并发 A→B→C 切文档时 C 不等待 B 未完成的 `doc.destroy()`。
   - `data/reports/gate02-human-walkthrough-r3-2026-12-23.md` 元信息行写「49/50 中文讲义」，实际 `.tmp/workflow/agent08/lectures.json` 为 `50/50` 含中文（声明人原文未提及该数，不影响凭据效力）。
   - 兜底无媒体课程初始打开落在 `tab-listen`（徽章「生成中」），切换讲义可见「查看原页」。
3. **GLQ 走查提出的体验改进建议（按 `AGENTS.md §5.5` 未在本轮擅自实施，仅登记供后续排期）**：
   - 计划页宽屏自适应 / 两列布局；强化「讲义 / 听讲 / 图表 / 原页 / 练习」当前模式视觉区分（尤其「原页」切换感）。
   - 提升「打开原页证据抽屉」入口可见度，并在「定位原文」处说明会打开 PDF 抽屉定位到对应页。
   - 计划页完成后保留「已完成」反馈并提供「撤销 / 查看已完成」入口；讲义「原文覆盖 80%」补充未覆盖说明；「音频未就绪」改为清晰状态说明或隐藏不可用入口；减少入门术语中英混排跳变。
   - 跨路由返回计划页时可评估是否保留自检 Toast 提醒（当前 GLQ 通过 `?selfcheck=1` 直达验证）。

### MEDIA-03 / API-04 本轮负责人裁决、实现口径与观察项（2026-12-24 / 2026-12-25）

1. **已裁决口径（负责人 2026-12-24 确认）**：
   - **D6（全局音频哈希缓存与私有删除解耦）**：不改动 `packages/db/src/schema.ts` 中 `DB-01` 锁定的 16 张 `public.*` 表；在迁移 `0003_media03_api04.sql` 新增 `api.audio_blobs`、`api.node_audio_assets`、`api.course_deletions`、`api.user_deletions`（含 `candidate_audio_keys jsonb`、RLS 与 `public.courses` `RESTRICTIVE` 策略 `courses_not_deleted`）。共享音频仅在最后一条引用物理删除后清理 S3 物理对象；课程/账号软删立即撤销本人与他方访问（含签名 URL、SSE），24h 内由 `startDeletionSweepScheduler` 定时硬删并支持 `failed` 重试（`await stopDeletionSweep()` 随服务关闭等待收束）。
   - **D7（分片合成落库首段可播）**：分片合成落库后即允许授权读取首段播放（`GET .../chunks/0`），全部拼接完成后写入整段资产并发 `asset_ready`；兼容前端客户端行为，未就绪/`failed`/`none` 均返回 HTTP `202`（无假 `hash`/`storageKey`/`segments`）。
   - **真实 TTS 授权与依赖复用**：授权使用 `.env.local` 的 `ARK_API_KEY`（密钥不打印不入库，Azure 继续延后）合成 3 段真实多片样本；批准复用锁文件已有 `fflate@0.8.4` 供 `apps/api` zip 导出（零新增包，已登记 `docs/upstream-reuse.md`）。
2. **`MEDIA-03` AC2 负责人特批（方案 B，2026-12-25）与人工记录勘误**：
   - `data/reports/media03-human-listening-2026-12-25.md`（SHA-256 `c6e2e236d0b9608a018d3de5a33ec09fdacd5be4c5849040dcd062223a2d6b19`，与 `.tmp/workflow/media03/human-listening-checklist.md` 一致）**保持原件字节不动**，不改写声明人 `GLQ` 签名或任何实测数据，以维持 `qa_reports/MEDIA-03-round2.md` 锁定的哈希与历史判定。
   - **勘误记录**：① 原表头 `实听 startMs` 与声明「句级起始时间」实为句末 **`endMs`**——41/41 行比对 `报告 endMs` 误差均 `0–210ms`（`0/41` 匹配 `报告 startMs`），受生成模板 `scripts/media03-tts.ts:279` 列序影响；② 原 `SHA-256 hash=...` 3 项实为 `report.json` 缓存键 `contentHash`，而非 `combined.mp3` 文件 SHA-256（实算依次为：`sample-1-routing` `892fb9e3d27ec64d2a11b362bf3cf470a9789f5d4df44bdd2170cf87acf95928`、`sample-2-cidr-formula` `725a026ba23d03cdb43451fc990304eb048e9d3a4c7903a10edf3a3ce43adfa1`、`sample-3-tcp-handshake` `6f8be3592b7c8513ad342e36fde3c5825c78caab93ec7a2f7c685c52954e0b85`）；③ 6 处零误差行含 3 段末句（`pitfall-1`/`memory-hook`/`memory-hook`），客观尾音仍延后 `+102ms`/`+48ms`/`+202ms`（均 `< 300ms`），像是保留了 `repEnd`。
   - **特批依据**：负责人 2026-12-25 明确书面特批（「我特别批准，用方案B」）接受「GLQ 41/41 `endMs` 人工核验 ≤210ms + `MEDIA-03-round2.md` 独立声学诊断 41/41 句 `startMs` `[-70,+270]ms`、`endMs` `[-250,+260]ms` 且 3 处分片接缝均在静音区间内」闭环 AC2 归档；保留 `MEDIA-03-round1.md` / `round2.md` `FAIL` 历史判定。
3. **非阻塞观察项与后续提醒**：
   - `API-04-round3.md`：① P2/P3 合成反向混合共享边（`delete.ts:193-198`）——遗留自定义路径对象先于 blob 路径删除时残留自定义对象（`deletion-verify` 诚实报 `allClear: false, objects: 1`）；② P3 `0003_media03_api04.sql:65-100` 裸 SQL 重放缺 `DROP POLICY IF EXISTS`（`drizzle migrate()` 幂等）；③ P3 `tts.ts:614-627` 回滚兜底删对象在 `ROLLBACK` 释放锁后执行存在极窄理论 TOCTOU。
   - `MEDIA-03-round2.md`：① P3 `scripts/media03-tts.ts:277,279` 模板列序与 `SHA-256 hash=` 文案易引发歧义，后续如重跑模板可拆为 `startMs`/`endMs` 双列并区分 `contentHash` 与 `fileSha256`；② P3 `sample-2-cidr-formula` 声学余量偏紧（`+270ms` / `+260ms` vs `300ms`）；③ P3 环境既有测试库 `qa_a4_ac1_33544_1798093671131` 未删；④ 本地 Docker SILO `examgraph` bucket 在 `API-04` round 2 验收清理时曾误清历史 `parse08-evidence*` 对象（已向负责人披露，Postgres 与仓库不受影响）。
   - **后续规格/接线事项**：① （已随 2026-12-25 `WEB-16` 补齐）`docs/privacy.md` 已记录 `GET /api/v1/account/deletion-verify` `allowDeletedUser`、凭据有效期与墓碑保留周期口径及真实供应商清单；② `maxTtsCharsPerCourse` 预生成与按需生成额度口径及 `enqueueAudioBatch` 接入生产 S10 队列留待管线接线/GATE-01；③ （已随 2026-12-25 `WEB-12` 闭环）`apps/web/src/stores/learn.ts` 的 `/audio`·`/diagrams` 404 缓存已细化为按 `courseId+nodeId` 缓存并支持按需生成清除。

### GATE-01 round 1 负责人裁决（2026-12-25）

1. **`GATE-01 AC2` 口径（组件门槛与端到端门槛分离，端到端作准）**：使用 `TRACK-02` 同一版真值与固定节点配对规则，分别报告 S3 节点 F1、S4 `gold-input` `hard` 边 F1，以及 S1–S7 最终图的节点/`hard`/`soft`/`allEdges` P/R/F1 与输入产物哈希。组件分数仅验证 `AGENT-03`/`AGENT-04` 单项能力；**`GATE-01` 门槛（节点 F1 ≥0.70、`hard` 边 F1 ≥0.65）以 S1–S7 最终图为准**，已配对诱导子图（round 1 `0.4000`）仅作诊断。历史基线保留：`GATE-01-round1.md` 端到端节点 F1=`0.7547`、`hard` 边 F1=`0.2750`（FAIL），另核实其重跑 `gold-input` `hard` F1=`0.6575` 与 `AGENT-04-round1.md`（`0.6667`、`0.6897`）属不同轮次 LLM 产出，后续须固定共同基线、输入产物与文件哈希。
2. **父导入任务完成时点与用量记账（S7 发布图谱，S12 终结父任务）**：S7 落库发布图谱后保持父导入 job 为 `running`，仅发 S7 `checkpoint`（含 `graphReadyAt`），不发 `done`；子任务（讲义/TTS/图表）独立结束不得提前终结父 job；S8–S11 完成或进入明确降级态后，S12 对账、清理临时对象并在同一终结事务中置 `jobs.status='done'` 且唯一一次发 `done`。所有真实模型调用（含 S8/S9 与重试）须绑定同一持久 `PgLedger`，按 provider attempt 幂等在同一事务写入 `jobs.checkpoint.usage` 与 `api.monthly_usage.tokens`（UTC 月份）并检查月额度；TTS 字符继续走 `incrementMonthlyChars`（缓存命中不计费）；S12 汇总 `done.cost` 不得对已入账的 `api.monthly_usage` 重复累加。
3. **T7 诊断微测题量（抽样 3 章 × 3 题 = 9 道客观题）**：T7 `GATE-01` 烟测按固定章节顺序抽样 3 章并记录章节 ID（UI 明示「本次抽样三章」，与 8 章全课 ≥16 题区分），每章目标 3 道 `usage='diagnostic'` 客观题（优先分散到不同节点，`openSelfChecks` 不计入客观题），按 `ON CONFLICT DO NOTHING` 实际插入行数计数；重跑按章补齐缺额而非因已有任意题就跳过。

### 仍需负责人裁决

下列编号指向具体的接口或产品取舍（D1 与 D2 已裁决并落地，见上方 D2 决议表；仅生产 OCR 服务部署与模型权重许可仍按 [upstream-reuse.md](upstream-reuse.md) 单列审批）。建议供负责人选择，当前 schema、数据库、对外路由均沿用已有版本；相关 feature 提案中应引用对应编号。

| 编号与最早受影响项 | 原文冲突及待决选择 | 建议和需要留存的证据 |
|---|---|---|
| D4 · ENGINE-08/10、API-01/03、WEB-04/07/08/11 | §3.7 用 `LearnMode` 存实际视图，包含 recall 却没有原页；没懂、自检失败和听到 90% 的反馈缺少可重放事件。设置页有考试日期/范围原文，state 原无对应字段（考试日期/范围文本已由 2026-12-18 WEB-04 裁决为可选 `examDate`/`scopeText` 字段）。每条边只能存一个 action，连续反向和改类型的组合未定义。 | 确认五视图的持久化与旧进度映射、反馈动作/去重/有效期、今日已开始任务 ID、范围更新触发和编辑叠加语义。确定 state 读回、增量合并及 dry-run 输入/环路径的表示。客户端反馈不能靠现有 `view` 动作猜测，判定按 `factors.penalty` 核对。[用户与事件契约](../packages/schema/src/user.ts) |
| D5 · DB-01 下游、AGENT-07、API-01/03 | §3.8 只建关键列的裁决已生效。仅从现有表还原不了 `CourseGraph` 的章节、summary/pageSpan、输入信号，题目的 usage/explanation，用户编辑与跨设备进度。§7 要登录、课程列表和恢复，但未给身份来源、列表及状态读取契约。 | 确认经授权的完整载荷事实源，以及与关系索引的一致性。建议用 `plans.payload.design` 回放该次判定，`diagram_judgments` 用作当前索引。确定会话、列表和恢复读取方式，明确既有根 `/health` 与 `/api/v1` 身份要求的边界。用第二台设备从服务端读回作证。 |
| D6 · MEDIA-03、API-04、WEB-16 | （`MEDIA-03`/`API-04`/`WEB-16` 已全部裁决并落地归档）§5.8 全局音频哈希与 §8.2 私有删除解耦已通过 `api.audio_blobs` + `api.node_audio_assets` + `api.course_deletions`/`api.user_deletions`（24h 硬删调度与 `candidate_audio_keys`）及 `Settings.vue`、`docs/privacy.md` 闭环。 | 保持 `DB-01` 16 张 `public.*` 表不变，删除验证、共享音频保护与设置页流程均已实测通过。[DB 迁移](../packages/db/drizzle/0003_media03_api04.sql) · [隐私声明](privacy.md) |
| D7 · AGENT-01/07、API-02、WEB-03/12 | §5.4 分批交付，§7.2 的 `done` 与 checkpoint 缺后续资产/用量恢复约定。讲义 GET 只写 `Lecture`，原清单写未就绪 202。图谱就绪后 15 秒要有首屏，此时用户可能还没有正式主线。首段音频需提前可播，§5.8 又描述整段拼接后通知。WEB-03 部分已由 2026-12-18 裁决（全量重放/游标续跑、done 对齐 graph、用量口径与预算常量、失败重试与 IndexedDB 禁用）。 | 确认图谱发布、S12、job 的完成时点，刷新时如何恢复完整快照或重放；确定无主线时首批对象、待就绪响应、分片授权读取。区分已提交 checkpoint 的去重与供应商已扣费但尚未本地提交的窗口，后者需真实幂等支持。 |
| D8 · TRACK-03 / AGENT-05 后续 | ENGINE-03/04/07/05 相关装箱、锁定、I5 诊断与缺数据估时口径已于 2026-12-11 裁决，见上方本轮列表。余下为 ILP 对照；同向重边优先级已于 2026-12-15 裁决（置信度优先，平手按 `hard > soft > related`）。 | ILP 使用与贪心相同的有效边、净预算、Done 与强制集合，另列 OPT=0。 |
| D9 · ENGINE-10、MEDIA-04、AGENT-09 | （**已于 2026-12-25 负责人裁决，详见 `examgraph.md §5.10`**）① `state` 可含循环（自环与多节点环），`flow/tree` 仍必须无环；② `sequence` 未提供 `timeOrder` 记 C3 `unresolved`，提供但不完整记 C3 `violation`；③ `compare` 仅验 `nodes.group` 与 `edges=[]` 并豁免孤立点；④ 全例外标签 C2 视为不适用（`passed=true, hits=0, total=0, rate=1`，前端显「锚定不适用」）；⑤ `force_off`/`force_on` 超预算/`optional`/全低分不自动制图同时生效（沿用 `ENGINE-10`）；⑥ `degraded` 不改 schema，复用 `kind='compare'`（两列 `步骤`/`原文依据`、`edges=[]`、`status='degraded'`、`step-01` 等稳定 ID、`caption` 说明原因、挂真实 `evidence`），正常图注 `hits/total`（`total=0` 显示「不适用」）。 | `MEDIA-04` 现有 `validate.ts` 已与 ①–④ 一致；`AGENT-09`/`WEB-13` 按 ⑤–⑥ 落地。 |
| D10 · AGENT-08、API-02、WEB-08（降级形状/WEB-06 口径已于 2026-12-21 裁决，见上方本轮裁决；API-02 待核其余讲义接口口径） | §3.4 对 `Lecture` 强制 3–6 段、2–4 个误区、3 个自问；§5.7 完全失败时仍要用有限原文生成有证据的大纲，并允许手动编辑。段术语集合为空时命中比的分母为 0，§7.1 只有获取和重写。 | 确认短材料的降级结构、无术语段的判定和编辑保存方式。推荐优先展示可回查的真实内容；如需按 degraded 放宽基数，先定兼容契约，再改共享类型。[讲义 schema](../packages/schema/src/lecture.ts) |
| D11 · GATE、TRACK-02/03、OPS | （**已于 2026-12-25 负责人裁决，详见 `examgraph.md §9.4`**）互斥判定顺序：**1. 不可用**（解析失败页率 >30%、节点 <10、讲义成功率 <50%、schema/DAG/证据校验失败、或 L0 主链路无法完成）→ **2. 需提示**（未达不可用但未同时满足严格可用，或 `sourceCoverage <0.6`，或图表降级率 >30%；含 10–19 节点、某章 <3 可学节点、主线讲义 50%–<100%、主线题不足但仍有题、失败率 10%–30%，单独计数并显示告警，不计入 6/8；0 失败页全讲义 15 节点课仍为「需提示」并注明「节点规模低于 20」）→ **3. 可用**（节点 ≥20、每章 ≥3 可学节点、主线讲义 100%、主线客观题 ≥80%、解析失败页 ≤10%、`sourceCoverage ≥0.6`、图表降级率 ≤30%、L0 端到端通过）。 | 仅「可用」计入 6/8；`GATE-01`/`TRACK-03`/`EvalView` 按此互斥顺序判定。 |

开工前对照当项 `specRefs`、生产方与消费方、现行 schema/导出和实际夹具。若 `check` 依赖未来功能，在本项验证自己能产出的数据，把真实入口的取证交给消费方并补上依赖。必须修改已定接口时，先按 AGENTS.md §6 取得裁决，再同步规格、清单和实现批次。历史 QA 报告保留原措辞和当时证据。

## 十二、开源复用交接（2026-12-10）

10 项开源候选的固定版本、许可、实测证据与接入边界集中在[开源选型记录](upstream-reuse.md)，并已于 **2026-12-10** 同步回 `examgraph.md` 与 `feature_list.json` 对应条目：

- **已完成落地的解析路径**：`PARSE-01/02/03/04/06/07` 已全部交付归档。PPTX 形状、组合仿射变换、表格网格、备注原文、阅读顺序与归一化均在 `packages/docparse` 原生 OOXML 路径独立实现，**未引入 `pptxtojson` 运行时依赖，也未抄录上游代码**（208 页 1478 文本单元 P/R=1.0000，25/25 有效备注逐字匹配，1709 个可绘块全在 `[0,1]`）。PDF 文本层已在 `apps/api` 引入 `pdfjs-dist@5.4.624`（兼容当前 Node 22.12 下限）并向 `docparse` 注入 `PdfOcrAdapter`。
- **尚未进入实施的复用门禁（开工前须单独审批）**：
  1. `WEB-15` 的 `@tato30/vue-pdf@2.3.1` 精确依赖 `pdfjs-dist@6.5.438`（要求 Node ≥22.13），高于项目当前 `>=22.12.0 <23.0.0` 下限及服务端现用 `5.4.624`，引入前须批准调高 Node 下限并统一前后端 PDF.js 版本与 worker（默认或 `/minimal`），否则选兼容 22.12 的版本。
  2. `PARSE-09` 扫描 PDF 本地 OCR 首选试验 `docling.rs`（`docling-serve`，私有 worker 调用、不在默认 Compose 启动下载权重），生产部署与固定模型清单许可另批；`marker` 仅作对照、禁用于 PPTX 且模型 OpenRAIL-M 须单独法务审查。
  3. `AGENT-09 / WEB-13` 参考 OpenMAIC 动作折叠但不引入 React `SlideCanvas`；`@openmaic/geometry` 因传递依赖 `svg-pathdata@8.0.0` 要求 Node ≥22.16，未获版本与需求批准不作包级引入。
  4. `MEDIA-01..03 / WEB-12` 借鉴 `speakAI` 事件接线（Azure SDK 参考 `1.49.0`）与 `open-notebook` 分阶段持久化，但中文句级毫秒对齐自研、缺词边界禁伪造时间、倍速仅用前端 `playbackRate` 且暂停拖动立即更新当前句；Azure/火山条款单核。
  5. `ENGINE-01 / WEB-11` 借鉴 `LearnGraph` 的“改动预览（草稿）→ 确认 → 基线版本冲突处理”，排期仍严格沿用 §4.4–§4.5；`AGENT-02 / API-01 / WEB-03` 借鉴 `KnowGraph` 的 `partialJson` 思路与 `DeepTutor` 提示词/去环分工，但 SSE 重放严格走 Postgres `job_events`（禁以浏览器 IndexedDB 替代）。

**下一批建议范围**：解析线（`PARSE-01..11`）与引擎 `ENGINE-03/04/07/05/10/06` 已完成独立验收归档。`ENGINE-11` 仍依赖 `TRACK-02`。并行候选为 `TRACK-02`（主金标课程双人标注）、`AGENT-01/02`（编排器骨架 + LLMClient 四档路由）与 `WEB-01`（Vue 3 SPA 骨架）。未决契约 D4–D11 仍按[第十一节](#仍需负责人裁决)在触及对应批次前裁决。
