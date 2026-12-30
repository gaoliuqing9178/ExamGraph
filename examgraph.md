# 考图急救站（ExamGraph）工程化产品文档

文档版本 v2.0（完整学习闭环版）｜2026-12-07｜替代 v1.1｜技术栈：Vue 3 + TypeScript + Node.js 22（Agent 运行时）｜模型与语音：由适配层隔离，见 §5.9

> **v2.0 的核心变化**：v1.1 是一个"排期 + 看证据"的工具，用户拿到任务清单后还得自己找资料学。v2.0 把它变成**能直接在里面学完的课程**——每个知识点自带讲义、口语讲解（TTS）、按需生成的流程图、练习题与自检，形成"排期 → 学 → 测 → 重排"的闭环。
>
> 为此有三处架构性转向：**预处理从"本地优先"改为服务端 Agent**（§2.3 ADR-1）、**证据模型从"页 + 行号"泛化为"页 + 块"以支持 PPTX**（§3.2）、**课件解析从只支持文本型 PDF 扩展为 PPTX / PDF / 图片三路统一**（§5.2）。这三处是连锁的，不能只改一处。

## 0. v1.1 → v2.0 变更摘要

| # | 变更 | 类型 | 影响范围 | 处理 |
| --- | --- | --- | --- | --- |
| C1 | 取消"本地优先"，改为服务端 Agent 编排 + 服务端持久化 | 架构 | §2、§3、§7、§8、§10 | ADR-1 / ADR-2 重写；隐私承诺改为"私有托管 + 可删除 + TTL" |
| C2 | PPTX 解析纳入 MVP（原先明确"不做"） | 范围 | §1.2、§3.2、§5.2、§5.3 | 新增 `packages/docparse`；证据模型泛化；LibreOffice 渲染链路 |
| C3 | 新增讲义（Lecture）生成，每个知识点可直接阅读 | 范围 | §3.3、§5.7、§6.3 | 新阶段 S8；每段强制挂证据，代码计算覆盖率防幻觉 |
| C4 | 新增 TTS 口语讲解 + 逐句高亮 | 范围 | §3.4、§5.8、§6.4 | 新阶段 S10；Azure Speech 主 / 火山备选；内容哈希缓存 |
| C5 | 新增流程图 / 时序图 / 状态图生成与画布 | 范围 | §3.5、§4.11、§5.10、§6.5 | 受约束 `DiagramSpec` + 标签锚定校验 + elkjs 布局 |
| C6 | "难懂"判定从隐式改为显式的**排期后二次判定** | 算法 | §4.11 | `confusionScore` 打分 + 阈值分流 + 学习方式分配 |
| C7 | 运行时重新评估：保留 Node.js 22 LTS，但包边界 runtime-agnostic | 选型 | §2.1、§2.3 ADR-3 | 论证为何不选 Bun / Deno / Workers 部署 |
| C8 | 新增"多课程可行性矩阵"评估 | 评估 | §9.4 | 8 门跨学科课程抽样，定义可行性门槛 |
| C9 | 砍线策略改为**能力分级 L0/L1/L2**，任何档位都能完整跑通 | 交付 | §11.2 | 不再用"砍功能"保进度，改用"降生成方式"保闭环 |
| C10 | 排期从 10 天调整为 T+12，并给 10 天压缩表 | 交付 | §11.1 | 范围增加约 40% |

保留 v1.1 中经过验证的部分：闭包比率贪心与 1-swap（§4.4）、日程装箱（§4.5）、敏感性分析（§4.6）、权重融合与估时（§4.7）、掌握度更新（§4.8）、ILP 对照（§4.9）、不变量 I1–I7（§4.10）、管线剪环规则（§5.6）、题库三级准入与双通道校验（§5.11）。

---

## 1. 产品范围与需求

### 1.1 范围与用户路径

本产品解决一件事：考前 24–72 小时内，在时间预算约束下回答"先学什么、怎么串起来学、可以暂缓什么"，**并且让用户不需要跳出平台去找资料**——每个知识点都有可以直接消化的内容。

不做的事项：题库社区、长期学习计划、笔记协同、非中文界面、移动端原生 App。

**主路径（七步全闭环）**

```text
① 新建课程：上传 PPTX / PDF 课件（可多份）+ 可选粘贴真题、老师划的范围、作业题
        ↓ Agent 后台解析，进度条实时可见（§5.1）
② 设置目标：目标分（60 / 80 / 90）、考试日期、每日可用分钟数
        ↓
③ 3–5 分钟客观微测：每章 2–3 题，初始化掌握度 p
        ↓
④ 今日任务：按天分组的任务流，每项含耗时、预计提分、保底标记
        ↓ 排期完成后触发【二次判定】§4.11 → 分配学习方式
⑤ 进入学习页：讲义 → 听讲（TTS 逐句高亮）→ 流程图 → 原页对照 → 练习
        ↓ 边学边记掌握度
⑥ 标记完成 + 1 分钟自检：1–2 题确认，更新 p，自动重排
        ↓
⑦ 回到今日任务，计划已按最新进度调整
```

### 1.2 功能需求

| ID | 需求 | 优先级 | 验收标准 |
| --- | --- | --- | --- |
| FR-01 | 课程创建与课件上传（PPTX / PDF 多文件，或独立图片） | P0 | 单文件 ≤ 200 MB；PPTX 与 PDF 可混合上传并合并为一门课；独立图片生成一个含 image 块的单页文档 |
| FR-02 | PPTX 解析：幻灯片文本、表格、备注页、图片、公式 | P0 | 抽检 200 张真实可见幻灯片，文本块精确率与召回率均 ≥ 98%；备注页 100% 收录；图片进入 VLM 图注流程 |
| FR-03 | PDF 解析：文本层提取 + 行级 bbox | P0 | 文本型 PDF 100% 行级可定位；扫描件明确提示并走 OCR 降级 |
| FR-04 | 章节切分与知识点抽取 | P0 | 30–80 个节点；每节点至少 1 条合法证据 |
| FR-05 | 先修依赖推理与环检测 | P0 | 产物必为 DAG；环按 §5.6 剪除并告警 |
| FR-06 | 多信号权重融合（范围 / 真题 / 作业 / 大纲） | P0 | 缺信号时自动降级并在界面标注 |
| FR-07 | 考前设置：目标分、考试日期、每日预算、范围文本 | P0 | 每日预算 ≥ 30 分钟；目标分三档 |
| FR-08 | 客观微测诊断 | P0 | 每章 2–3 题，总时长 3–5 分钟；判分为纯函数 |
| FR-09 | 今日任务视图（默认主视图） | P0 | 按天分组；含耗时、提分、学习方式徽章、证据入口 |
| FR-10 | 排期引擎与动态重排 | P0 | 120 节点 p95 < 100 ms（服务端）；硬依赖永不违反；不超预算 |
| FR-11 | **难懂度二次判定** | P0 | 排期产出后 200 ms 内完成；阈值可调；用户可手动覆写 |
| FR-12 | **讲义生成**（每节点：一句话结论、分步讲解、例题、误区、术语、记忆钩子） | P0 | 每段挂证据；`sourceCoverage ≥ 0.6`；生成失败可单独重试 |
| FR-13 | **TTS 听讲**（AI 朗读讲义，逐句高亮，可倍速） | P0 | 首段音频 3 s 内起播（缓存命中）；时间轴与句子对齐误差 < 300 ms |
| FR-14 | **图表画布**（流程图 / 时序图 / 状态图 / 对比表） | P0 | 生成的图节点标签 ≥ 80% 能在原页或讲义中锚定到；否则降级为步骤列表 |
| FR-15 | **学习页**（讲义 / 听讲 / 图表 / 原页 / 练习 五视图切换） | P0 | 五种视图共享同一节点上下文；离开页面记住进度位置 |
| FR-16 | 精简依赖画布（章级聚合、选中高亮上下游） | P0 | 章级默认；可在画布上确认 / 删除 / 反向边 |
| FR-17 | 原页证据抽屉 / 渲染 | P0 | PPTX 与 PDF 统一按 bbox 高亮；坐标失配时退化为整页 + 文本列表 |
| FR-18 | 人在回路校正 | P0 | 成环操作被拒绝并显示环路径；改动后即时重算 |
| FR-19 | 三档分级清单与一键纳入 | P0 | 纳入前预览被挤出的任务及分差 |
| FR-20 | 练习题（微测 + 随堂 + 自检） | P0 | 三级可信标注；确定性判分；每主线节点 ≥ 1 题 |
| FR-21 | 掌握度更新与重排 | P0 | 完成 / 自检 / 手动微调均触发；重排只改未锁定部分 |
| FR-22 | 学习事件记录 | P0 | 记录视图、时长、完成度（用于 §9.4 与效果分析） |
| FR-23 | 多课程可行性评估页（隐藏路由） | P1 | 展示 8 门课的解析 / 图谱 / 讲义 / 图表 / 成本矩阵 |
| FR-24 | 数据导出、删除、账号注销 | P1 | 全量导出 JSON + 原始文件；删除后 24 h 内物理清除 |
| — | 手写笔记 OCR、公式 OCR 到 LaTeX（仅 VLM 截图提取） | 不做 | 范围外 |
| — | 多语言界面、语音问答对话 | 不做 | 范围外 |

### 1.3 非功能需求

标注"待实测"的为目标假设值，须在 T+4 前用首批实测校准，不得事后修改度量定义。

| 指标 | 目标 | 度量方式 |
| --- | --- | --- |
| 排期重算 p95 | < 100 ms（120 节点，服务端单核） | `bench:engine` |
| 二次判定 p95 | < 200 ms（同上） | 同上 |
| 完整导入（200 张 PPTX） | < 6 分钟（待实测） | 管线计时 |
| 首屏讲义可用 | 图谱就绪后 15 s 内（主线前 3 个节点优先） | 管线计时 |
| TTS 首段起播 | 缓存命中 < 300 ms；未命中 < 3 s | 前端性能埋点 |
| 单课程 Token 预算 | 默认 120 万（单步预算见 §5.1，用户月配额见 §7.3） | usage 汇总 |
| 单课程 TTS 字符预算 | 默认 12 万字（约 90 分钟音频） | 合成日志 |
| 单课程端到端成本 | < ¥15（中等模型 + 神经语音，待实测） | 成本看板 |
| 可用性 | 服务可用性 99%（比赛期内） | 健康检查 |
| 隐私 | 课件默认私有；他人不可索引；用户可一键删除 | 权限测试 + 删除验证 |
| 浏览器 | Chrome / Edge / Safari 最新两个主版本 | E2E 矩阵 |
| 无障碍 | 听讲模式满足 WCAG 2.1 AA 对比度；全键盘可操作 | axe 扫描 |

### 1.4 "完整跑通"的定义（Definition of Done）

v1.1 的验收只看"排期结果对不对"，导致演示像流程动画。v2.0 的验收标准是**一个陌生用户能不能真的学完**：

> 在一台陌生电脑上打开网址 → 登录 → 拖入一份真实课程 PPTX（≥ 60 张）和一套真题 → 12 分钟内得到带讲义的课程 → 进入今日任务 → 点开第一个知识点 → 读完讲义、听完音频、看懂流程图、做完 3 道练习 → 掌握度从红变黄/绿 → 计划自动重排 → 关闭浏览器重新打开，进度仍在 → 换一台设备登录，进度仍在。

这条链路必须有一条 Playwright E2E 用例端到端覆盖（§10.1），任何一环断掉都不算达线。

---

## 2. 技术选型与总体架构

### 2.1 技术栈

版本以实际 lockfile 为准。Vue 3 + Node 22 是应用边界；开源组件按原有接口接入，候选、固定源码与夹具实测见[开源选型记录](docs/upstream-reuse.md)。选型记录中的候选不自动成为运行时依赖；引入生产包、移植上游源码/提示词或增加容器时，须在对应 feature 范围审核中单列版本、传递依赖、Node 下限与许可义务（移植代码保留版权、许可证、NOTICE 与改动说明）。

| 层 | 选型 | 用途与理由 |
| --- | --- | --- |
| 前端框架 | Vue 3（Composition API，`<script setup lang="ts">`）、Vite、TypeScript strict | 沿用 v1.1，迁移成本为零 |
| 前端状态 / 路由 | Pinia、Vue Router | 轻量、TS 友好 |
| UI 组件 | Naive UI | 中文生态、表格与表单完善 |
| 依赖画布 | Vue Flow + elkjs | 有向图层级布局成熟；elkjs 服务端与浏览器同源 |
| 文档渲染 | PDF.js（PDF 与 PPTX 转出的 PDF 共用）；Vue 宿主候选 `@tato30/vue-pdf` | 用 `#overlay` 与 `PageViewport` 定位证据（不以 `highlightText` 替代块框）。`2.3.1` 精确依赖 `pdfjs-dist@6.5.438`（要求 Node ≥22.13），低于项目当前 `>=22.12.0 <23.0.0` 下限且高于服务端现用 `pdfjs-dist@5.4.624`；采用前须先批准调高 Node 下限并统一核对前后端版本与 worker（默认自带或 `/minimal` 自配），否则选用兼容 22.12 的 PDF.js 版本 |
| 图表渲染 | Vue Flow（只读模式）+ 服务端 SVG 导出 | 可交互、可导出到答辩 PPT；不接入 React 白板渲染器（见 §5.10） |
| 前端存储 | IndexedDB（仅缓存：最近课程、音频分片、渲染位图） | 缓存而非事实源，不可充当 `job_events` 重放源 |
| 后端运行时 | **Node.js 22 LTS** + TypeScript | 见 ADR-3 的论证 |
| 后端框架 | Fastify + Zod + pino + `@fastify/rate-limit` | 轻量、Schema 校验、结构化日志 |
| 数据库 | PostgreSQL 16 + Drizzle ORM | 图谱、任务、学习事件；JSONB 存结构化产物 |
| 队列 | pg-boss（基于 Postgres） | 长任务持久化队列，免引入 Redis |
| 对象存储 | S3 兼容（生产 Cloudflare R2，本地 SILO，保留 S3 API） | 原件、抽取图片、TTS 音频、SVG |
| 文档解析 | `fflate` + `fast-xml-parser` 原生解析 OOXML；宿主 `apps/api` 用 `pdfjs-dist` 提取 PDF 文本层并注入 `packages/docparse` | 原生 OOXML 链路已独立实现可见页、形状/表格、备注、阅读顺序与归一化（未引入 `pptxtojson` 运行时依赖；OMML 分支保留作 PARSE-05 对照） |
| OCR 降级（扫描 PDF，可选） | 注入 `PdfOcrAdapter`；本地首选试验 `docling-project/docling.rs`（`docling-serve`，MIT），`datalab-to/marker` 仅作对照 | 仅由私有 worker 调用，不在默认 Compose 启动下载权重；生产服务部署与模型权重许可另行审批（见 §5.2 与 [docs/upstream-reuse.md](docs/upstream-reuse.md)） |
| 版式转换 | LibreOffice headless（独立容器） | PPTX → PDF，保真渲染 |
| 语音合成 | `LLMClient` 旁的 `TTSClient` 适配层 | 主：Azure 神经语音（带 WordBoundary，参考上游 SDK `1.49.0`）；备：火山引擎 |
| 视觉模型 | `vision` tier（Qwen-VL / 豆包视觉 / Gemini Flash 任一） | 图片图注、公式截图转 LaTeX |
| Agent 编排 | 自研 `packages/agent`（确定性工作流 + LLM 步骤 + 状态机） | 见 ADR-4 |
| 求解器（仅评估） | highs (WASM) | ILP 对照，保持单一语言栈 |
| 工程化 | pnpm workspaces、ESLint、Prettier、tsup | Monorepo 共享类型与引擎 |
| 测试 | Vitest、fast-check、Vue Test Utils、Playwright | 单元 / 性质 / 组件 / 端到端 |
| CI / 部署 | GitHub Actions、Docker Compose（api + postgres + silo + libreoffice） | 见 §10 |

### 2.2 总体架构：服务端 Agent + 三层存储

```text
┌───────────────────────── 浏览器（Vue 3 SPA）─────────────────────────┐
│ 今日任务 / 学习页（讲义·听讲·图表·原页·练习）/ 依赖画布 / 导入进度      │
│ 本地缓存：最近课程快照、音频分片、PDF 渲染位图（Capacitor 无关，纯 IndexedDB）│
└───────────────────────────────┬──────────────────────────────────────┘
                                │ HTTPS + SSE
┌───────────────────────────────▼──────────────────────────────────────┐
│ apps/api（Fastify，Node 22）                                          │
│  ├─ REST：课程 / 图谱 / 计划 / 讲义 / 题目 / 学习事件                   │
│  ├─ SSE：导入进度、讲义流式生成、TTS 分片就绪通知                       │
│  ├─ packages/agent：Agent 编排器（状态机 + 工具 + 重试 + 降级）          │
│  └─ packages/engine：规划引擎（纯函数，服务端权威）                     │
├──────────────────────────────────────────────────────────────────────┤
│ worker 进程（pg-boss 消费）                                            │
│  ├─ parse job   →  S1 解析为 DocPage[]，PPTX 另转 PDF 供渲染             │
│  ├─ graph job   →  S2–S7 切章、抽取、校验、赋权与图谱发布                │
│  ├─ content job →  S8 讲义 / S9 题库 / S10 TTS / S11 图表               │
│  └─ eval job    →  可行性矩阵与 ILP 对照                                │
├──────────────────────────────────────────────────────────────────────┤
│ Postgres：courses / nodes / edges / plans / lectures / jobs / events   │
│ 对象存储：原文件 / 抽取图片 / PDF 渲染件 / TTS 音频 / 图表 SVG           │
└──────────────────────────────────────────────────────────────────────┘
                                │
                     外部模型 API（LLM / VLM / TTS）
```

与 v1.1 的结构差异：**浏览器不再承担解析与排期**。原 `pdf-worker` / `engine-worker` / `layout-worker` 三个 Worker 全部取消，`Comlink` 依赖移除。换来的是：手机与平板也能用、跨设备同步、PPTX 有服务端 LibreOffice 可用。

### 2.3 关键架构决策（ADR）

| ADR | 决策 | 理由 | 代价 |
| --- | --- | --- | --- |
| **1** | **撤销"本地优先"，改为服务端持久化 + 服务端计算** | 要在平台里真正学完，就需要 TTS、LibreOffice、VLM、长任务队列，这些放不进浏览器；跨设备连续学习也要求服务端状态 | 必须重写隐私模型（§8.2），并承担存储成本与合规责任 |
| **2** | **PPTX 解析在服务端，渲染链路统一为"PPTX → PDF → pdf.js"** | pptx 是 OOXML 压缩包，形状坐标原始单位为 EMU，转 PDF 后 1:1 保持页面尺寸，**归一化 bbox 可直接复用**，与 PDF 共用一套高亮代码 | 引入 LibreOffice 容器（镜像约 500 MB）；转换失败需降级路径 |
| 3 | **运行时仍用 Node.js 22 LTS，可移植性约束落在 schema / engine / docparse 三个包** | 见下方论证 | 少量性能损失（相对 Bun） |
| 4 | **Agent 是"确定性工作流 + LLM 步骤"，不是自由 ReAct 循环** | 教育产物必须可复现、可评估、成本可预测；自由 agent 会带来不可控的 token 消耗与不可解释的路径 | 灵活性略低，新需求要改工作流图 |
| 5 | **讲义每段强制挂证据，覆盖率由代码计算** | 延续 v1.1"禁止模型自由摘录"的思路：讲义是最容易被幻觉污染的地方，必须可回查 | 生成后多一道校验与重试 |
| 6 | **图表输出受约束的 `DiagramSpec`，而非直接让模型写 Mermaid/SVG** | 结构化 spec 可校验（标签锚定、环检测、节点数上限）、可布局、可缓存、可导出 | 需要自研渲染层 |
| 7 | **TTS 合成结果按内容哈希全局缓存** | 同一段讲义只合成一次；预置课程可预生成；降本 80% 以上 | 需要对象存储与哈希索引 |
| 8 | **"难懂"由排期后的二次判定决定，不由用户主观勾选** | 用户不知道自己哪里不会；系统有 p、难度、闭包深度、自检结果四个客观信号 | 需要校准阈值，冷启动期判定可能不准 |
| 9 | 用户改动存为 UserEdits 叠加层 | 共享图谱不被污染，可撤销、可导出 | 每次需合成有效图 |

**ADR-3 的论证（"Node.js 不是定死的"重新判断）**

考虑过三个替代方案，结论是保留 Node 22 LTS，但把"可替换性"落到包边界而不是运行时替换：

| 候选 | 优势 | 为什么本次不选 |
| --- | --- | --- |
| Bun 1.x | 内置 SQLite、`Bun.serve` 原生 SSE、启动快 3–5×、内置测试器 | 本项目的瓶颈在 LLM 网络等待与 LibreOffice 子进程，不在运行时；而 pg-boss、Drizzle 迁移、`child_process` 流式 stderr 解析在 Bun 上仍是边界区域。比赛期稳定性优先 |
| Deno 2 | 权限模型、TS 原生 | npm 生态兼容层对 `pdfjs-dist`、`pptx` 解析中的 Buffer 语义有摩擦 |
| Cloudflare Workers + Durable Objects | 免运维、边缘延迟低 | PPTX 解压 + 200 页 PDF 渲染需要的 CPU/内存超出 Workers 限制；LibreOffice 无法运行 |

因此：运行时确定在 Node 22 容器里，但**约束包边界**——`packages/schema`、`packages/engine`、`packages/docparse` 只用 `fetch`、`ReadableStream`、`WebCrypto`、`TextDecoder` 和 `fflate`，不直接 `import 'node:fs'`；IO 通过注入的 `Storage` 接口进入。CI 提供可选、非阻断的 **Bun 冒烟 job**（§10.2）。

### 2.4 Monorepo 结构

```text
examgraph/
├─ apps/
│  ├─ web/                    # Vue 3 SPA
│  └─ api/                    # Fastify 服务 + worker 入口 + pg-boss 消费者
├─ packages/
│  ├─ schema/                 # Zod 模式 + 推导类型（前后端共享的唯一事实来源）
│  ├─ db/                     # DB-01 的 Drizzle 表与迁移
│  ├─ engine/                 # 纯函数：有效图、闭包贪心、装箱、敏感性、权重融合、掌握度、判分、难懂度打分
│  ├─ docparse/               # PPTX（OOXML）与 PDF → DocPage[]；runtime-agnostic
│  ├─ agent/                  # 编排状态机、工具注册、重试与降级、prompts/*.md
│  ├─ media/                  # TTSClient、时间轴对齐、DiagramSpec 校验与 elkjs 布局、SVG 导出
│  └─ eval/                   # 评估 CLI：P/R/F1、ILP 对照、可行性矩阵、成本统计
├─ docker/
│  ├─ Dockerfile.api          # node:22-alpine + 字体
│  └─ Dockerfile.libreoffice  # soffice headless
├─ data/
│  ├─ fixtures/pptx/          # 合成 PPTX 夹具 + 8 门开放授权真实样本与 manifest
│  └─ presets/<courseId>/     # 开放授权预置课：manifest / graph / lecture / quiz / slides.pdf
├─ scripts/                   # 边界/严格模式检查、Schema 导出、DB 运维与解析指标脚本
├─ qa_reports/                # 独立子代理验收报告与汇总索引
├─ docs/                      # 交接手册、开源选型、标注规范、实验方案、隐私政策
└─ .github/workflows/
```

---

## 3. 数据模型

### 3.1 设计原则

1. **Zod 是唯一事实来源**，类型全部推导，前后端共用 `packages/schema`。
2. **课件原文件与渲染件分开存**：原文件（PPTX/PDF）进对象存储；`DocPage` 布局进 Postgres JSONB；渲染位图按需生成并缓存在对象存储。
3. **生成物按内容哈希复用**。讲义使用 `Lecture.contentHash`，图表使用 `diagrams.content_hash`，音频使用 `AudioAsset.hash`。
4. **用户侧只写 `UserEdits` 与 `UserStudyState`**，共享图谱只读。

### 3.2 课件抽象：DocPage 与 DocBlock

v1.1 的 `Evidence = { docId, page, lineIds }` 只能表达 PDF 的"行"。PPTX 的天然单元是**形状**（文本框、表格、图片、组合），因此抽象为"块"。

```ts
// packages/schema/src/doc.ts
export type DocKind = 'pdf' | 'pptx' | 'image';

/** 归一化 0~1，原点左上 */
export interface BBox { x0: number; y0: number; x1: number; y1: number }

export type BlockKind = 'text' | 'table' | 'image' | 'formula' | 'chart' | 'note';

export interface DocBlock {
  id: string;                 // 稳定 id：pdf 为 "L<行号>"，pptx 为形状 id "sp3" / 表格单元格 "sp5!r2c1"
  kind: BlockKind;
  text: string;               // 文本内容；image 先为空，由 VLM 回填 caption
  bbox?: BBox;                // 页内归一化坐标；缺失时不可画框（如备注）
  order: number;              // 备注专用 -1；参与阅读的块用非负整数
  role?: 'title' | 'body' | 'note';   // pptx 由占位符/字号推断；pdf 由字号分位推断
  fontSize?: number;          // 归一化到页高的比例，用于标题识别
  caption?: string;           // 仅 image：VLM 生成的一句话图注
  keyTerms?: string[];        // 仅 image：VLM 提取的关键术语
  latex?: string;             // 公式转写；图片图注也可带识别出的 LaTeX（§5.3）
  speech?: string;            // 仅 formula：口语化读法，供 TTS 用，如 "c 等于 w 乘以 p"
}

export interface DocPage {
  docId: string; page: number;          // 1-based
  kind: DocKind;
  width: number; height: number;        // pt，用于 LibreOffice 转换后的比例校验
  hasTextLayer: boolean;
  blocks: DocBlock[];
  diagnostics?: DocDiagnostic[]; // 逐页诊断；旧数据可省略
}

export interface DocDiagnostic {
  code: 'partial' | 'ocr_degraded' | 'render_failed' | 'ratio_mismatch';
  message?: string;
}

/** 证据：页 + 块引用。展示用 quote 由 blocks 文本拼接，永不接受模型自由书写 */
export interface Evidence { docId: string; page: number; blocks: string[] }
```

可见空白页保留原页号，无形状且无备注时返回 `blocks: []`。纯图片页保留可引用的 `image` 块。

**阅读顺序推断（PPTX 没有天然顺序，这是解析质量的关键）**

```text
1. role = 'title' 的块排最前（占位符类型为 title/ctrTitle，或字号 = 页内最大且面积占比 > 8%）
2. 有备注的页在 DocPage.blocks 中保留一个 kind=role='note' 的块，专用 order=-1。
   备注按 docId/page/blockId 回查，排除出正文阅读与朗读；仅参与阅读的块从 0 连续编号。
3. 其余块按 y 中心分桶（桶高 = 页高 / 12），桶间按 y 升序
4. 桶内按 x 升序（y 中心仅用于 x 并列时兜底）；若两块的 y 重叠超过 60% 且 x 区间不重叠，视为同一视觉行，按并查集合并为同一组：组内按 x 升序，组间按组内首个块位置排序（合并组可跨原桶号）
5. 分组形状（grpSp）递归展开后再参与排序，避免整块被当成一个单元
```

**坐标体系的一致性**：PPTX 原始单位为 EMU（1 英寸 = 914400 EMU），归一化用 `sldSz` 的 `cx/cy`。转 PDF 后如果 LibreOffice 保持页面尺寸 1:1（通常如此），同一份归一化 bbox 可以直接映射到 pdf.js 的渲染画布。**必须校验**：`|slideAspect − pdfAspect| / slideAspect > 1%` 时，该文档标记 `layoutMismatch = true`，证据面板退化为"整页渲染 + 原文块列表高亮"，不画 bbox 框。

### 3.3 图谱（沿用 v1.1，扩展字段）

```ts
export type NodeType = 'concept' | 'calculation' | 'derivation' | 'comprehensive';
export type DependencyType = 'hard' | 'soft' | 'related';   // related 仅展示

export interface Chapter { id: string; title: string; order: number }

/** 学习方式：由二次判定（§4.11）分配 */
export type LearnMode = 'read' | 'listen' | 'visual' | 'practice' | 'recall';

export interface KnowledgeNode {
  id: string; chapterId: string; title: string; summary: string;
  nodeType: NodeType; difficulty: 1 | 2 | 3 | 4 | 5;
  pageSpan: { docId: string; from: number; to: number };
  minutes: number;                       // c_v，见 §4.7
  weight: {
    value: number;                       // w_v，全图求和 = 100
    confidence: number;
    shares: { scope: number; exam: number; homework: number; outline: number };
  };
  evidence: Evidence[];
  terms: { term: string; def: string }[]; // 术语表，讲义与图表锚定校验的词典
}

export interface KnowledgeEdge {
  id: string; source: string; target: string;   // source 是 target 的前置
  type: DependencyType; confidence: number; why: string;
  evidence: Evidence[];
  origin: 'llm' | 'rule' | 'golden' | 'user';
}

export interface ExamQuestion {
  id: string; examId: string; year?: number; questionNo: string;
  qtype: string; totalScore: number; text: string;
  allocations: { nodeId: string; share: number; confidence: number }[];
}
export interface ScopeSignal {
  id: string; rawText: string;
  matches: { nodeId: string; emphasis: 'in' | 'key'; confidence: number }[];
}
export interface HomeworkItem { id: string; text: string; nodeIds: string[] }

export interface CourseGraph {
  schemaVersion: 2; courseId: string; name: string; license: string;
  docs: { docId: string; name: string; kind: DocKind; pages: number;
          sha256: string; layoutMismatch: boolean }[];
  chapters: Chapter[]; nodes: KnowledgeNode[]; edges: KnowledgeEdge[];
  exams: ExamQuestion[]; scope: ScopeSignal[]; homework: HomeworkItem[];
  signalSummary: { examCount: number; hasScope: boolean; hasHomework: boolean;
                   overallConfidence: 'low' | 'medium' | 'high' };
  pipeline?: { promptVersion: string; models: Record<string, string>; generatedAt: string };
}
```

### 3.4 讲义（Lecture）

这是 v2.0 "能直接学"的核心载体。结构刻意做成**可朗读、可校验**的形状：

```ts
// packages/schema/src/lecture.ts
export interface LectureSection {
  id: string;
  title: string;            // 小标题，口语化（会直接进 TTS 口播稿）
  body: string;             // 2–5 句，纯文本，不含 Markdown 语法符号
  formula?: string;         // 可选：LaTeX，展示用
  speech?: string;          // 可选：formula 的口语读法
  evidence: Evidence[];     // 必填，至少 1 条
}

export interface Lecture {
  nodeId: string;
  contentHash: string;      // 用于 TTS / 图表的缓存键
  tldr: string;             // 一句话结论
  outline: LectureSection[];            // 3–6 段
  workedExample?: {
    stem: string;
    steps: { text: string; formula?: string }[];   // 3–6 步
    answer: string;
    evidence: Evidence[];
  };
  pitfalls: string[];       // 2–4 条常见错误
  memoryHook?: string;      // 一句话记忆锚点，杜绝编造口诀
  selfCheck: string[];      // 3 个费曼式自问（不判分）
  sourceCoverage: number;   // 0~1，由代码计算，见 §5.7
  status: 'draft' | 'verified' | 'degraded';
}
```

**`sourceCoverage` 的计算（纯代码，不调模型）**

```text
对讲义每一段：
  抽取段内术语（长度 ≥ 2 且出现在 node.terms 或全课程术语表）
  计算该段术语在原页中的命中比例：J = |T_段 ∩ T_页| / |T_段|
  若 J < 0.3，该段标记"无依据"
sourceCoverage = 有依据段数 / 总段数
若 < 0.6 → 触发一次带"依据清单"的重写；仍不达标则 status = 'degraded'，
       界面显示"本讲义部分内容未能在课件中找到原文依据，请以原页为准"
```

### 3.5 图表（DiagramSpec）

不让模型直接写 Mermaid 或 SVG——那既无法校验也无法布局。改为受约束的结构：

```ts
// packages/schema/src/diagram.ts
export type DiagramKind = 'flow' | 'sequence' | 'state' | 'tree' | 'compare';

export interface DiagramNode {
  id: string;
  label: string;            // ≤ 18 字；必须锚定到原页或讲义（§5.10 校验）
  shape: 'rect' | 'diamond' | 'circle' | 'note';
  group?: string;
  detail?: string;          // 悬浮展开的一行补充
}
export interface DiagramEdge {
  from: string; to: string;
  label?: string;           // 如"是"/"否"/"超时"
  style: 'solid' | 'dashed';
  arrow: 'normal' | 'none' | 'both';
}
export interface DiagramSpec {
  nodeId: string;
  kind: DiagramKind;
  title: string;
  caption: string;          // 一句话说明这张图解释了什么
  nodes: DiagramNode[];     // ≤ 18
  edges: DiagramEdge[];     // ≤ 30
  groups?: { id: string; label: string }[];
  legend?: { label: string; color: string }[];
  evidence: Evidence[];
  layout?: { nodes: Record<string, { x: number; y: number; w: number; h: number }> };
                            // 服务端 elkjs 计算后回写，前端只渲染
  status: 'verified' | 'degraded';
}
```

`compare` 类型（对比表）复用同一结构：`nodes` 的 `group` 表示列，`edges` 留空，前端渲染为表格——保持一个渲染器。

### 3.6 音频（AudioAsset）

```ts
// packages/schema/src/audio.ts
export interface AudioSegment {
  sentenceId: string;       // 对应 LectureSection.id 或 tldr/selfCheck 的序号
  startMs: number; endMs: number;
  text: string;             // 该句口播文本，供字幕显示
}
export interface AudioAsset {
  hash: string;             // sha256(voiceProfile + 口播稿)，全局缓存键
  nodeId: string;
  voiceProfileId: string;
  storageKey: string;       // 对象存储路径，如 audio/<hash>.mp3
  format: 'mp3';
  durationMs: number;
  segments: AudioSegment[]; // 逐句时间轴，驱动高亮
  status: 'pending' | 'ready' | 'failed';
}
```

### 3.7 用户侧

```ts
export type EdgeEdit =
  | { action: 'confirm' } | { action: 'delete' } | { action: 'reverse' }
  | { action: 'setType'; type: DependencyType };

export interface UserEdits {
  edges: Record<string, EdgeEdit>;
  addedEdges: KnowledgeEdge[];
  nodes: Record<string, { minutes?: number; weight?: number }>;
  forcedInclude: string[];
  /** 用户手动覆写难懂判定：'force_on' 生成图，'force_off' 不生成 */
  diagramOverride: Record<string, 'force_on' | 'force_off'>;
}

export interface UserStudyState {
  schemaVersion: 2; courseId: string;
  target: 60 | 80 | 90;
  dailyBudget: { date: string; minutes: number }[];
  /** 【D4 裁决 2026-12-18】考试日期 YYYY-MM-DD 与范围原文；可选，经 state 增量写入/读回持久化 */
  examDate?: string;
  scopeText?: string;
  nodeStates: Record<string, {
    p: number; source: 'default' | 'quiz' | 'manual' | 'completed';
    updatedAt: string;
  }>;
  done: string[];
  edits: UserEdits;
  params: Partial<PlanParams>;
  /** 学习进度：记住每个节点停在哪一段、哪个视图（D4 裁决 2026-12-21：可选 view 精确区分原页 source） */
  progress: Record<string, { mode: LearnMode; view?: 'lecture' | 'listen' | 'diagram' | 'source' | 'practice'; sectionId?: string; scrollY?: number; audioMs?: number }>;
}

/** 学习事件：既是进度，也是 §9.4 的效果证据 */
export interface LearningEvent {
  id: string; userId: string; courseId: string; nodeId: string;
  mode: LearnMode;
  action: 'open' | 'view' | 'audio_play' | 'audio_end' | 'diagram_view' | 'practice' | 'complete';
  seconds: number; at: string;
}
```

### 3.8 Postgres 表

| 表 | 主键 | 关键列 | 备注 |
| --- | --- | --- | --- |
| users | id | email, created_at, deleted_at | 软删除，24 h 后硬清 |
| courses | id | user_id, name, license, status, created_at | status: parsing / ready / failed |
| documents | id | course_id, kind, filename, sha256, pages, storage_key, parse_status | kind: pdf / pptx（D2-5 新增的 `image` 迁移随 API-01 扩展） |
| doc_pages | `[doc_id, page]` | layout jsonb | DocPage，含 blocks |
| nodes | id | course_id, chapter_id, title, node_type, difficulty, minutes, weight jsonb, evidence jsonb, terms jsonb | |
| edges | id | course_id, source, target, type, confidence, why, evidence jsonb, origin | |
| lectures | node_id | content_hash, payload jsonb, source_coverage, status, updated_at | |
| diagrams | `[node_id, seq]` | content_hash, spec jsonb, svg_key, status | 同一节点按 seq 区分图表 |
| audio_assets | hash | node_id, voice_profile_id, storage_key, duration_ms, segments jsonb | hash 全局唯一 → 天然缓存 |
| quiz_items | id | course_id, node_id, qtype, stem, options jsonb, answer_key, trust_tier | |
| plans | id | course_id, user_id, params jsonb, payload jsonb, engine_version, created_at | 保留最近 20 份便于回放 |
| user_node_state | `[user_id, node_id]` | p, source, updated_at | |
| learning_events | `[id, at]`（id 为 bigserial） | user_id, node_id, mode, action, seconds, at | 分区表，按月 |
| jobs | id | kind, course_id, status, progress, checkpoint jsonb, error jsonb | pg-boss 元表之上加业务视图 |
| job_events | `[job_id, seq]` | type, payload jsonb | SSE 重放源 |
| diagram_judgments | `[course_id, node_id]` | confusion, factors jsonb, required boolean | 二次判定可复现 |

对象存储布局：

```text
{courseId}/source/{docId}.{pptx|pdf}     # 原文件，私有
{courseId}/page/{docId}/{n}.webp         # 渲染位图缓存
{courseId}/image/{docId}/{blockId}.png   # 抽取的图片（供 VLM 与证据面板）
{courseId}/diagram/{nodeId}/{hash}.svg   # 图表
audio/{hash}.mp3                          # 音频全局去重
```

---

## 4. 规划引擎设计

引擎位于 `packages/engine`，纯 TypeScript、无 IO 依赖，服务端权威执行。有效约束图、闭包贪心与 1-swap、带种子的敏感性分析、权重和二次判定均以本节为准。学习路线或课堂工具产生的节点与边须先经过 S5 校验，再成为引擎输入。离线 `packages/eval` 在同一目标与约束下用 HiGHS 对照，引擎运行时不加载求解器。

### 4.1 输入、输出与参数

```ts
interface PlanParams {
  target: 60 | 80 | 90;
  pPost: number;            // p′：0.70 / 0.85 / 0.92
  pFloor: number;           // 全红基线 0.15
  margin: number;           // target = 60 时 5，其余 0
  softMode: 'discount' | 'promote';
  softDiscount: number;     // 0.15
  bufferRatio: number;      // 每日缓冲 0.10
  minChunk: number;         // 15
  splitThreshold: number;   // 60
  stabilityBoost: number;   // 1.15
  swapRounds: number;       // 50
  confusionThreshold: number;  // 【v2.0】0.62，见 §4.11
  diagramBudget: number;       // 【v2.0】每门课最多生成的图表数，默认 24
}

interface ExplainCard {
  gain: number; minutes: number;
  prereqs: { nodeId: string; minutes: number }[];
  signals: { scope: number; exam: number; homework: number; outline: number };
  confidence: number; risk?: string;
}

interface PlanTask {
  id: string; nodeId: string; day: number; minutes: number;
  kind: 'prereq' | 'core' | 'practice';
  gain: number; floor: boolean; stability?: 'robust' | 'borderline';
  explain: ExplainCard;
  /** 【v2.0】由 §4.11 的二次判定写入 */
  modes: LearnMode[];                  // 推荐学习方式，首位为主
  confusion: number;                   // 0~1
  diagram: 'required' | 'optional' | 'none';
  lectureStatus: 'ready' | 'pending' | 'degraded';
  audioStatus: 'ready' | 'pending' | 'none';
}

/** 【v2.0】二次判定的整体产出 */
interface PlanDesign {
  judgments: { nodeId: string; confusion: number; factors: ConfusionFactors;
               diagram: 'required' | 'optional' | 'none'; modes: LearnMode[] }[];
  diagramQueue: string[];              // 按学习顺序排的待生成图节点
  audioQueue: string[];                // 待生成音频节点
  summary: { totalNodes: number; diagramRequired: number; listenFirst: number };
}

interface Plan {
  tasks: PlanTask[];
  sprint: string[];
  defer: { nodeId: string; reason: 'low_ratio' | 'long_chain' | 'low_signal'; explain: ExplainCard }[];
  expected: { before: number; after: number; target: number; threshold: number; feasible: boolean };
  changes?: { moved: number; added: number; removed: number };
  warnings: string[];
  design: PlanDesign;                  // 【v2.0】
}
```

### 4.2 数值模型

```text
归一化    Σ w_v = 100
目标 p′   target = 60 → 0.70；80 → 0.85；90 → 0.92（用户可调）
增量得分  ΔE_v = w_v · max(0, p′ − p_v)
有效耗时  c_eff(v) = c_v · clamp((p′ − p_v) / (p′ − p_floor), 0, 1)
期望总分  Ê(S) = Σ_v w_v · q_v，q_v = max(p_v, p′)（v ∈ S ∪ Done），否则 p_v
通过阈值  θ = target + margin
可达性    Ê_max = Ê(全部未掌握节点)；Ê_max < θ → 提示"学完全部也只能到约 X 分"
颜色分档  p < 0.35 红；0.35 ≤ p < 0.75 黄；p ≥ 0.75 绿（手动取 0.15 / 0.55 / 0.90）
净预算    budgetRemaining = Σ_d floor(dailyBudget[d].minutes · (1 − bufferRatio)) − lockedTodayMinutes
```

### 4.3 有效图构建与编辑期校验

1. 合成有效图：对 CourseGraph 应用 UserEdits。
2. 约束边选择：只有 `hard` 与（promote 模式下）`soft` 参与约束；置信度 < 0.5 且未确认的边不参与，仅作虚线提示。`related` 永不参与。
3. 无环校验（Kahn）。用户新增 / 反向 / 改类型遵循「改动预览（草稿）→ 确认 → 基线版本冲突检查」（参考 LearnGraph 编辑工作流，见 [docs/upstream-reuse.md](docs/upstream-reuse.md)），试算成环则拒绝并返回环路径；不引入上游“未满足先修标阻塞 / 超期排期”模型，排期仍严格按 §4.4–§4.5 执行。
4. 传递约简仅用于画布展示；闭包计算用完整约束边。
5. 结果按（节点集合、约束边集合、参数）哈希缓存。

### 4.4 闭包比率贪心（核心选择算法）

记 H(v) 为 v 尚未掌握的硬先修传递闭包（含 v）。把 H(v) 中不在 S 的节点整体加入的边际成本是 `c_eff` 之和，边际收益是闭包内各节点经软先修折扣后的增量得分之和。

```ts
function select(ctx: Ctx): Set<NodeId> {
  const S = new Set(ctx.done);
  let budget = ctx.budgetRemaining;
  // 1. 保底预留
  for (const v of ctx.forcedInclude) {
    const cost = closureCost(v, S);
    if (cost <= budget) budget -= addClosure(S, v);
    else ctx.warnings.push(`强制纳入节点 ${v} 的前置闭包超出剩余预算，已跳过`);
  }
  let floorUsed = 0;
  for (const v of sortByRatioDesc(ctx.floorNodes)) {
    const cost = closureCost(v, S);
    if (cost === 0 || cost > budget) continue;
    budget -= addClosure(S, v);
    floorUsed += cost;
  }
  if (floorUsed > ctx.budgetRemaining * 0.6)
    ctx.warnings.push('时间极紧，保底考点已占去超过 60% 预算');

  // 2. 比率贪心
  for (;;) {
    let best: Cand | null = null;
    for (const v of ctx.candidates) {
      const H = closure(v).filter(u => !S.has(u));
      const cost = sum(H, c_eff);
      if (cost === 0 || cost > budget) continue;
      const gain = sum(H, u => ΔE(u) * softFactor(u, S, H));
      let score = gain / cost;
      if (ctx.target === 60 && Ehat(S) < ctx.theta)
        score /= (1 + 0.2 * hardDepth(v)) * (1 + 0.15 * (difficulty(v) - 1));
      if (ctx.todayPrev.has(v)) score *= ctx.params.stabilityBoost;
      best = pick(best, { v, H, cost, gain, score });   // 并列按 nodeId 升序
    }
    if (!best) break;
    add(S, best.H); budget -= best.cost; rank.set(best.v, ++counter);
  }
  // 3. 1-swap 局部改进（最多 swapRounds 轮）
  return S;
}
```

60+ 达线后切换为普通比率继续填充，多出的任务用于加固，不提前结束。

### 4.5 日程装箱与三档分级

**装箱**

1. 对 S \ Done 做拓扑排序，同层按入选顺序升序。
2. `c_eff > splitThreshold` 的节点拆成概念学习（40%，`core`）与真题演练（60%，`practice`）；两段相邻、可跨日。
3. 每日容量 = `floor(当日分钟数 × (1 − bufferRatio))`，顺序填充；块不小于 `minChunk`。
4. 因碎片排不下的节点整体回滚两段，后继须等其未掌握约束先修实际装箱成功才能进入主线。剩余独立节点继续尝试装箱。`c_eff < minChunk` 或拆分后任一段小于 `minChunk` 时也视为无法装箱，不人为增加耗时。
5. **【v2.0】同一天的相邻同类任务合并为"学习会话"**（连续 3 个 `core` 且合计 ≥ 45 分钟），避免一天内 8 张卡片来回切换——实测这是注意力损耗的最大来源。

**三档分级**

- **主线**：实际装箱且未掌握约束先修满足的节点。满足 floor 判据者带"保底"标记并在选择阶段预留闭包预算：难度 ≤ 2，`c_eff ≤ 20`，`hardDepth ≤ 1`，`ΔE > 0`，`weight.confidence ≥ 0.5`。
- **最后冲刺**：未进入主线（包括碎片回退）的正收益候选中，得分 ≥ 最后实际入选主线节点得分 60% 的边界节点，最多 8 个。先按自检失败优先，再按得分降序、节点 ID 升序。没有实际入选主线时不使用最后入选节点阈值，普通候选进入暂缓，自检失败节点仍优先进冲刺。超出 8 个冲刺位的正收益候选进入暂缓。
- **锁定与零预算**（D8，2026-12-11 负责人裁决）：调用方显式传入今日已开始的原子任务并原样保留，其耗时先扣除所属日容量与净预算；预算缩小到锁定时长以下时给出告警，剩余预算 ≤ 0 不新增任务。自检失败且无法装箱时优先进冲刺，遵守 8 个上限和 I2。
- **建议暂缓**：其余 `ΔE > 0` 且未掌握、不在 Done 的节点，附原因 `long_chain` / `low_signal` / `low_ratio`，固定附文案"仅基于现有样本估算，如老师口头强调请一键纳入"。存在未进入主线的未掌握先修时取 `long_chain`，否则置信度 <0.5 取 `low_signal`，其余取 `low_ratio`。
- **一键纳入**：写入 `forcedInclude`，纳入前预览被挤出的任务。

### 4.6 重排稳定性与敏感性分析

- **重排触发**：完成任务、改边、改预算、改 p；300 ms 防抖。锁定已完成与今日已开始的任务。
- **敏感性**：K = 40 次蒙特卡洛，PRNG 用 mulberry32，种子取（图 + 状态）哈希。每次对 w 与 c 独立乘 U(0.8, 1.2) 后只跑选择。`f ≥ 0.9` 标"稳健必学"，`f ≤ 0.1` 标"稳健暂缓"，其余"边界摇摆"。

### 4.7 权重融合与估时（初始参数，须由金标课程校准）

```text
对每类信号 k ∈ { scope, exam, hw, outline }，得节点上的非负分布 D_k(v)，Σ_v D_k(v) = 1
  D_scope：范围内 1，标重点 2，范围外 0
  D_exam ：Σ_q 分值_q · share(q, v) · decay(year_q)，再归一化；decay = 0.85^(今年 − 出题年)
  D_hw   ：习题 / 作业涉及 v 的次数，归一化
  D_out  ：节点页幅占课件总页数的比例
可靠度 r_k
  r_scope = 用户提供且确认 ? 1 : 0
  r_exam  = (1 − e^(−n_q / 10)) · 平均映射置信度
  r_hw    = 0.6 · (1 − e^(−n_h / 15))
  r_out   = 0.3
优先级系数 π = { scope: 1.0, exam: 0.8, hw: 0.5, outline: 0.3 }
λ_k = π_k · r_k / Σ_j π_j · r_j
w_v = 100 · Σ_k λ_k · D_k(v)
若提供了范围：范围外节点在其他信号上的 D_k 先乘 ε = 0.1 再归一化
weight.confidence = Σ_k π_k · r_k / Σ_k π_k

耗时 c_v = clamp( base[nodeType] + 2 · 页幅 + 5 · (difficulty − 3), 15, 90 )
  base = { concept: 15, calculation: 25, derivation: 30, comprehensive: 35 }
```

> **v2.0 补充**：`c_v` 表示掌握该节点所需的总学习时间，`c_v = clamp(0.6 · 读 + 0.4 · 练, 15, 90)`。读使用上式按类型、页幅与难度估算；练由调用方提供的题量及题型分钟数，或该节点汇总练习分钟数估算。S7 尚无练习数据时暂以练=读回退并告警，S9 题库可用后由调用方传入练习估时重算。
>
> **缺失信号口径**（D8，2026-12-11 负责人裁决）：缺出题年份按 `decay=1`；参考年份显式传入。某信号无有效非零分布时其有效可靠度置 0，再对其余信号重新归一化。非空有效图全部信号均无有效分布时均分权重、`confidence=0` 并告警。空图返回空结果。仅确认范围才影响可靠度及其他信号的范围外折扣。每个节点的 `shares` 为各路融合贡献占该节点总贡献的比例，零贡献节点各项为 0。

### 4.8 掌握度更新规则

- **微测初始化**：n 题答对 c 题，`p = (c + 0.6) / (n + 2)`（先验 Beta(0.6, 1.4)）。例：2/2 → 0.65，1/1 → 1.6/3（显示为 0.53），0/2 → 0.15。
- **未直接测到的节点**：`p = 0.5 × 同章已测均值 + 0.5 × 0.30`。
- **硬先修上限**：`p_v ≤ min(硬先修 p) + 0.25`；`source = manual` 时不生效。
- **完成任务**：`p ← max(p, p′)`，`source = completed`，加入 `done`。
- **1 分钟自检**：通过 `p ← max(p, 0.85)`；未通过 `p ← min(p, 0.50)`，移出 `done`，保留在计划中并触发重排，**同时把该节点标为"没懂"，参与下一次二次判定**。
- **【v2.0】随堂练习**：学习页内做题，答对率 `a` 时 `p ← clamp(0.7·p + 0.3·a, 0, 0.95)`，作为过程信号，不移出 `done`。
- **【v2.0】讲解完成信号**：听讲音频播放到 90% 以上记 `heard = true`，仅用于二次判定与学习方式推荐，不直接改 p。

### 4.9 离线最优性对照（ILP，仅用于评估）

```text
变量  x_v ∈ {0,1}：v 是否本轮学习
      z_v ∈ {0,1}：v 是否存在至少一个未满足的 soft 先修
目标  max Σ_v ΔE_v · (x_v − δ · z_v)
约束  Σ_v c_eff(v) · x_v ≤ T_remaining
      x_u ≥ x_v              对每条 hard 边 u → v（u 未掌握）
      z_v ≥ x_v − x_u        对每条 soft 边 u → v（discount 模式）
      x_v = 1                对 Done 与可行 forcedInclude
```

用 highs 在 Node 内求解。最优性差距 = `(OPT − 贪心) / OPT`。

### 4.10 不变量与边界情况

| 编号 | 不变量 | 验证方式 |
| --- | --- | --- |
| I1 | S 对未掌握硬先修闭合 | 性质测试 |
| I2 | 总耗时不超过净预算 | 性质测试 |
| I3 | 任务顺序满足硬先修在前 | 性质测试 |
| I4 | 同输入同输出（含敏感性，同种子） | 单元测试 |
| I5 | 其他输入相同且仅预算增加时，Ê 的相对降幅以低预算计划的 Ê 为基数，诊断阈值为 1%。低预算 Ê=0 时不允许下降。若增加预算令此前不可行的 forcedInclude 闭包变得可行，该预算对豁免但须记录新增可行的强制节点、闭包与两次 Ê。2026-12-11 负责人批准本项作诊断，保留全部偏差、超限种子及最小反例，超限不阻断 ENGINE-05 | 性质测试与已知反例诊断 |
| I6 | 已掌握节点不排任务；Done 不被移出 | 性质测试 |
| I7 | 重排只改变未锁定部分 | 单元测试 |
| **I8** | **二次判定对同一（Plan, State, 参数）输出一致** | 单元测试 |
| **I9** | **每个 `diagram: 'required'` 的节点最终都有图或显式降级标记** | 单元测试 + 集成测试 |
| **I10** | **每个主线任务都至少有 1 种可用学习方式**（讲义或音频或原页） | 集成测试 |

边界情况：预算为 0；全部已掌握；目标不可达；空图；孤立节点；闭包成本超预算；**所有节点 confusion 低于阈值（不生成任何图）**；**图表预算耗尽（按 confusion 降序取前 N，其余标 optional）**。

### 4.11 排期后二次判定："难懂"如何被定义

v1.1 没有"难懂"这个概念——所有节点一视同仁地给一张任务卡。v2.0 需要它，因为**图表和 TTS 都要花真金白银，不能对所有知识点无差别生成**。

**判定时机**：第一次排期（§4.4–4.5）产出 `Plan` 之后，对 `Plan.tasks` 中的每个节点做一次打分。此时才知道"哪些节点真的会进入用户的学习路径"——对没进主线的节点生成图表纯属浪费。

```ts
interface ConfusionFactors {
  difficulty: number;      // norm(difficulty)，1..5 → 0..1
  chainDepth: number;      // norm(hardDepth)，≥4 记 1
  timeCost: number;        // norm(minutes, 15..90)
  unmastered: number;      // 1 − p_v
  relationLoad: number;    // (入度 + 出度) / 全课平均度数，clamp 0..1
  penalty: number;         // 自检未通过 +0.25；用户点"没懂" +0.25
}

function confusionScore(f: ConfusionFactors): number {
  const base = 0.30 * f.difficulty
             + 0.20 * f.chainDepth
             + 0.15 * f.timeCost
             + 0.20 * f.unmastered
             + 0.15 * f.relationLoad;
  return clamp(base + f.penalty, 0, 1);
}
```

**分流规则**

| confusion | `diagram` | 推荐学习方式 `modes`（首位为主） |
| --- | --- | --- |
| ≥ `confusionThreshold`（默认 0.62） | `required` | `visual` → `practice` → `read` |
| 未达 required 阈值且 ≥ 0.45 | `optional`（预算允许时生成） | `listen` → `practice` → `read` |
| 其余 | `none` | 记忆/概念型 `listen` → `read`；计算型 `practice` → `read` |

**学习方式的分配还要看节点类型**，纯分数会误导（一道纯记忆的流程题不该被推去画图）：

```text
if nodeType ∈ {calculation, derivation} → 主推 practice（必须有 workedExample）
if nodeType = concept 且 difficulty ≥ 4   → 主推 visual（流程图讲清"是什么、怎么串"）
if nodeType = concept 且 difficulty ≤ 2   → 主推 listen（2 分钟听完就走）
if nodeType = comprehensive              → 主推 visual + practice
```

**图表预算分配**：`diagramBudget`（默认 24）按 confusion 降序分配；用户手动 `force_on` 的优先占用预算，超出时挤掉 confusion 最低的 `required` 项并降级为 `optional`。

**为什么必须二次而不是一次**：第一次排期时只有 p、w、c 三个量；二次判定还要用到"这个节点是否在主线里""分布密度在整张图里的相对位置""用户上一轮的自检结果"。前者是全局静态量，后者是相对的、依赖计划的量——顺序不能颠倒。

**可复现**：`ConfusionFactors` 与最终 `confusion` 一并落库到 `diagram_judgments`，便于答辩时解释"为什么这两张图被生成、那三个没生成"。

**2026-12-12 自主开发裁决（负责人授权本次会话自行决策，ENGINE-10 的 D4/D9）**

- 二次判定入口接收有效图、排期结果、用户状态、完整参数，以及调用方显式提供的 `selfcheckFailed` / `misunderstood` 节点集合。同类反馈按节点去重，各贡献 0.25。集合代表当前仍有效的反馈，清除、事件持久化和回放由 API/WEB 后续实现。未提供集合按空处理。
- `hardDepth` 复用排期模型的未掌握约束先修深度，promote 模式含提升后的 soft 边。`timeCost` 使用节点完整估时（含用户估时覆写），按 15–90 归一化，拆分任务共用同一份节点判定。`relationLoad` 统计有效图中端点存在的全部展示边，以全课节点数计算平均度数，无边时为 0。
- 原始分流先比较 required 阈值（含等号），再比较 0.45。`force_off` 最终为 none 且不进入图队列。`force_on` 优先占额，同组按 confusion 降序、nodeId 升序，超过硬预算的项降为 optional。其后依次给原始 required、optional 分配剩余额度，各组同样按分数和 ID 排序。
- 全部节点低于 required 阈值且无 force_on 时，本轮不自动生成图。存在 required 或 force_on 时，optional 可使用剩余额度。获配 optional 保持 optional，未获配 required 降为 optional，`diagramQueue` 是本轮实际生成集合。force_off 仍覆盖所有自动分配。
- 判定只覆盖主线任务的唯一节点。图与音频队列按 day 升序、同日任务数组顺序取每节点首次出现，不因 core/practice 重复。音频队列包含 modes 中有 listen 的节点。推荐列表至少保留 read，图额度不改变原始分数对应的学习方式。
- 本入口填充尚未生成资产的 pending/none 状态，保留已有任务的 lectureStatus/audioStatus。判定结果沿用现有 Plan/PlanDesign schema。新增纯函数从既有 engine 根入口导出。

---

## 5. 内容生成 Agent

### 5.1 Agent 形态与状态机

代码位于 `packages/agent`，由 `apps/api` 的 worker 进程驱动。它**不是**自由 ReAct 循环，而是"确定性工作流 + LLM 步骤 + 受控重试"（ADR-4）：

- **确定性**：阶段顺序固定，输入输出由 Zod 约束，同一输入可复现；
- **Agent 性**：每步有失败重试、降级路径、工具选择（是否调 VLM、是否重写讲义、是否丢弃题目），以及基于中间结果的动态决策（剪哪条环、砍哪个节点的图）；
- **可恢复**：每步产出写 `job_events`，`(jobId, stepKey)` 幂等；进程重启后从最后一个 `checkpoint` 续跑。

```ts
export interface Step<I, O> {
  key: string;                       // 幂等键，如 "S3:ch4"
  tier: TaskTier;                    // fast | reasoning | verify | vision
  run(input: I, ctx: StepCtx): Promise<O>;
  retry: { max: number; backoffMs: number[] };
  degrade(input: I, ctx: StepCtx, err: Error): Promise<O>;   // 必填，不允许无降级
  budget?: { tokens: number };       // 单步配额，超出即触发降级
}
```

### 5.2 解析层：三路课件统一为 DocPage[]

```text
              ┌── PPTX ──▶ fflate 解包 ──▶ OOXML 遍历 ──▶ SlideLayout
上传文件 ─────┤                                              │
              ├── PDF  ──▶ 宿主 pdfjs-dist adapter ──▶ docparse 行合并 / PageLayout │
              │                                              ▼
              └── 图片 ──▶ VLM 图注 ──▶ 伪页            DocPage[]（统一）
                                                             │
                        LibreOffice → PDF → pdf.js 渲染 ◀────┘（仅 PPTX，供前端渲染）
```

有文本层的 PDF 由宿主 `pdfjs-dist` adapter 读取 fragment，docparse 合并文本行为 DocBlock；`pdfjs-dist` 不进入可移植包。扫描页由注入的 `PdfOcrAdapter` 处理（上传可显式标记扫描件，未标记但零文本行时仍自动兜底）。本地 OCR 首选试验 `docling-project/docling.rs`（`docling-serve`，`/v1/convert/file`），仅由私有 worker 调用，优先传待识别页或受控服务端副本并保留原文档页号；PDF 左下原点 pt 与 PPTX 左上 EMU 属不同坐标系，须按每条 provenance 自身的原点及对应页尺寸转换到 §3.2 左上归一化坐标，跨页元素分别绑定到各来源页；不在默认 Compose 启动时下载权重，具体模型与许可按上游固定清单单独核验。`datalab-to/marker` 仅作扫描 PDF / 表格 / 公式的独立对照（其 PDF 页索引从 0 起、块框左上原点）；**禁止用于 PPTX**（其先转 HTML 再转临时 PDF，无法证明原幻灯片位置），且其模型采用修改版 OpenRAIL-M（含营收/融资与竞争限制），生产采用须按使用主体与权重逐项审查。服务超时或无法提供可信坐标时沿用 §6.7 的整页定位，课程原件外发边界见 §8.2。

**原生文本 PDF 的行数对照（PARSE-01 AC1）**：以 `pdftotext` 提取的非空文本行作为独立基线。每份 PDF 单独判定，偏差为 `abs(整份实际文本块数 - 整份基线行数) / 整份基线行数`，整份基线行数须非零、偏差须严格小于 5%。逐页记录基线行数、实际块数和偏差，并抽检行定位，用于查找差异；5% 不作为单页门槛。扫描件单独验证 OCR 降级，不纳入此项统计。

**PDF 标题推断（PARSE-01 AC3）**：用合并后的行字号计算页内 P50 和 P90（最近秩）。有可信行框且字号 ≥ P90、行框面积严格大于页面积 5% 时，标记为 `title`。对有至少两行原生文本、未走 OCR 的页面，紧凑标题也可通过以下任一条件标记：

- 字号 ≥ P90 且 ≥ P50 的 1.25 倍，行框位于页首（`y0 ≤ 0.20`）或水平居中（行框中心距页中线 ≤ 页宽的 8%）。
- 行框位于页首且水平居中，字号 ≥ P50 的 0.95 倍，并有明确章、节等标记（如 `第一章：行列式`、`Chapter 2: Energy`；序号后须有冒号或为行尾）。此分支不强制达到 P90。

其余为 `body`。多行标题分别标记，不合并或改动原有块 ID、顺序及证据坐标。紧凑标题规则不改变 OCR 降级条件，也不用于 OCR 结果。验收优先使用人工标定的真实 PDF 首页，包含面积不足 5% 的标题行；不足五份时用已知真值的独立 PDF 补齐，另测无标题页。

### 5.3 PPTX 解析（`packages/docparse/src/pptx/`）

**复用范围**。PARSE-02/03/04/06/07 已在 `packages/docparse` 原生 OOXML 路径上独立实现并验收通过（含可见页序、组合仿射变换、表格网格、备注原文与阅读顺序），未引入 `pptxtojson` 运行时依赖，也未抄录上游代码。`pptxtojson@3.0.2` 的本地对照证据（含隐藏页、缺失 `chOff/chExt` 与 OMML 分支分析）归档于[上游实测记录](docs/upstream-reuse.md)，供后续维护与 PARSE-05 公式对照参考。

**解包与遍历**

```text
1. fflate.unzip → 得到 XML 与 media 二进制
2. 读 ppt/presentation.xml 的 sldSz（cx, cy）作为归一化基准
3. 按 ppt/presentation.xml 的 p:sldIdLst 顺序取 slideN（每项 r:id 到 ppt/_rels/presentation.xml.rels 查 Target）。
   **不是**按 rels 文件里 Relationship 条目的出现顺序，也不是按文件名字典序（否则页序会乱，
   这是最常见的坑：slide10.xml 会排在 slide2.xml 前面；真实课件里 rels 条目顺序与演示顺序往往完全无关）
4. 对每张 slide：
   a. 跳过 show="0"（隐藏页不产出 DocPage；DocPage.page 按可见页序 1..N 编号，PARSE-08 另维护“可见页 → 渲染 PDF 页号”映射，映射不入 DocPage）
   b. 遍历 p:spTree 的子元素：
      p:sp        → 文本形状：a:p / a:r / a:t 取 run 文本；a:pPr 取段落属性
      p:graphicFrame → a:graphic/a:graphicData：
                       uri 含 "table"   → a:tbl，逐个 a:tc 生成 block（id 形如 "sp5!r2c1"）
                       uri 含 "chart"   → c:chart，取类别名与系列名生成 text block
                       uri 含 "diagram" → dgm:relIds 指向 SmartArt，退化为 image block 并送 VLM
      p:pic       → a:blip r:embed → rels 查 media 路径 → image block
      p:grpSp     → 递归展开，子形状坐标用 grpSpPr 的 chOff/chExt 换算回页面坐标
      mc:AlternateContent → 优先 Choice（含 m:oMath 公式），fallback 是图片
   c. 形状坐标：a:xfrm/a:off(x,y) 与 a:ext(cx,cy)，EMU → 归一化 (x/cxPage, y/cyPage)
   d. 备注页：slideN.xml.rels 里 type 含 "notesSlide" → 读 a:t，合并为 role='note' 的单个 block，
      **保留在本页 blocks 中，order=-1、省略 bbox，排除出正文阅读顺序**，但作为讲义的强证据（老师口述重点往往只在备注里——这是 PPTX 相对 PDF 的最大红利）
5. role 推断：<p:ph type="title|ctrTitle"> → title；字号为页内最大且面积 > 8% → title；
   notesSlide → note；其余 body
6. 阅读顺序按 §3.2 的规则推断
```

**公式处理**：`m:oMath` 里的 `m:t` 拼起来是线性文本（如 `E=mc2`），直接展示会丢结构。做法：抽出线性文本后交给 `vision` tier 还原 LaTeX，并同时生成口语读法写入 `speech`（TTS 用）。**这是唯一允许模型"改写"原文的地方**，因为它作用在一个结构化的数学片段上，且结果不回写原文。`pptxtojson` 的 OMML 转 LaTeX 分支仅作离线对照参考，不替代线性原文保留、vision 读法与超时回退链路（见 [docs/upstream-reuse.md](docs/upstream-reuse.md)）。

**图片与 VLM 触发条件**（成本控制的关键）：

```text
对每个 image block 计算：
  textOnPage  = 该页全部 text block 的字符数
  imageArea   = 该 block 的 bbox 面积
触发 VLM 的条件（满足任一）：
  ① textOnPage < 80 且 imageArea > 0.25     —— 整页靠在图上讲
  ② block 属于 title 所在页且 imageArea > 0.15
  ③ 该页正文块平均 < 6 字（页面无正文块时按平均 0 字处理，同样触发）  —— 典型示意图 / 纯图页
  ④ 前 3 页（封面/大纲，帮助章标题判断）
每门课 VLM 调用上限默认 120 次，超出按"页序 × 面积"降序取前 120
```

VLM 返回 `{ caption, keyTerms[], type, latex? }`，写入 block 的 `caption / keyTerms / latex`。这些字段会进入 S3 知识点抽取的输入，也会在证据面板里作为图片的替代说明显示。

**失败与降级**

| 情况 | 处理 |
| --- | --- |
| ZIP 损坏 / 非 pptx | 拒绝上传，提示"文件可能已损坏或为 .ppt 旧格式（请另存为 .pptx）" |
| 某些 slide XML 解析异常 | 该页标记 `parse_status = 'partial'`，其余页继续；导入完成后汇总提示"N 页解析不完整" |
| 全篇无文本（纯图片课件） | 强制走 VLM 图注，产出节点数会偏少，界面提示"该课件为图片型，建议补充 PDF 版" |
| LibreOffice 转换超时（> 90 s） | 渲染降级为"仅文本证据列表"，学习页的原页视图显示纯文本 |
| 长宽比失配 > 1% | `layoutMismatch = true`，禁用 bbox 高亮，改为"整页 + 块文本列表高亮" |

### 5.4 全阶段表（S1–S12）

| 阶段 | 名称 | 输入 | 输出 | 模型角色 | 降级 |
| --- | --- | --- | --- | --- | --- |
| S1 | 课件解析 | 原始文件 | `DocPage[]` | vision（仅图片/公式） | 见 §5.3 |
| S2 | 章节切分与骨架 | `DocPage[]` | `Chapter[]` + 页范围 | fast（规则优先，LLM 纠偏） | 按每 25 页切章并告警 |
| S3 | 知识点抽取 | 按章分组文本（正文、备注与可用图注） | `KnowledgeNode[]`（全课 30–80）+ 术语表 | reasoning | 单章重试 2 次，仍失败标记该章待手动补 |
| S4 | 先修依赖推理 | 章内节点 + 跨章核心摘要 | `KnowledgeEdge[]` | reasoning | 先章内后跨章，避免上下文爆炸 |
| S5 | 确定性校验与剪环 | S3+S4+`DocPage[]` | 合法 DAG + 告警 | 无（纯代码） | 见 §5.6 |
| S6 | 多信号对齐 | 节点 + 真题/范围/作业 | `ExamQuestion` / `ScopeSignal` / `HomeworkItem` | fast + reasoning | 无信号直接跳过并标降级 |
| S7 | 权重融合与估时 | S5+S6 | `weight` + `minutes` | 无（`packages/engine` §4.7） | 恒成功（大纲兜底） |
| **S8** | **讲义生成** | 节点 + 该节点原页块 + 术语表 | `Lecture` | reasoning | 见 §5.7；降级为"大纲式摘要" |
| **S9** | **题库生成与校验** | 节点 + 原页文本 | `QuizItem[]` | reasoning + verify | 见 §5.11 |
| **S10** | **口播稿与 TTS** | `Lecture` | `AudioAsset` | 规则 + TTS | 见 §5.8；失败则该节点 `audio = 'none'`，不影响学习 |
| **S11** | **难懂判定与图表生成** | `Plan` + 节点 | `DiagramSpec` + SVG | reasoning + 校验 | 见 §5.10；降级为步骤列表 |
| **S12** | **产出汇总与结算** | 全部产物 + 用量 | 完整课程包 + 成本明细 | 无 | 清理任务，通知前端落库 |

**分阶段执行策略（"能完整跑"的关键）**：

```text
第一批（图谱就绪即交付）：S1 → S2 → S3 → S4 → S5 → S6 → S7      ~3–4 分钟
第二批（用户马上要用）：S8 讲义（主线前 5 个节点）→ S9 题目       ~60 秒
第三批（后台增量）：S8 其余节点 → S10 TTS → S11 图表（按 learning 顺序逐个就绪）
```

用户在第二批完成时就能开始学习；第三批产物在用户学习的间隙陆续到位，前端通过 SSE 的 `asset_ready` 事件点亮"听讲"和"看图"按钮。这既保证 12 分钟内可用，又不需要等全部生成完。

### 5.5 结构化输出与提示词

- **集中管理**：`packages/agent/prompts/<stage>_v<N>.md`，版本号写入 `CourseGraph.pipeline.promptVersion`，便于回放与回归对比。
- **结构化约束**：所有抽取与生成阶段 JSON Schema / Structured Output，温度 0.1（出题 0.3，讲义 0.4）。
- **证据防幻觉**：Prompt 只允许输出 `{ page, blocks }`，禁止模型自由改写原文摘录；展示文本始终由 `DocPage` 按 block 拼出。
- **自动修复**：Zod 校验失败时把错误拼入修复提示重试（最多 2 次），仍失败走该阶段降级策略。
- **流式解析与中文提示参考**（[docs/upstream-reuse.md](docs/upstream-reuse.md)）：
  - 流式增量抽取可借鉴 KnowGraph `partialJson.js`，在 worker 内仅提取已闭合的白名单字段，须正确处理跨分片 UTF-8 与同字段重复更新；最终产物仍须全量通过 Zod 校验后才落库发布。
  - S3/S5/S8 的中文提示词与后处理分工可参考 DeepTutor（提示词结合章节覆盖、引用与概念图，代码负责去环、排序与补覆盖），所有证据仍按 ExamGraph 的 `docId/page/blocks` 校验，不引入上游后端、PDF 工具链、素材或权重。

### 5.6 确定性校验与剪环（S5）

1. **证据合法性过滤**：逐项核对 `docId/page/blocks`，剔除不存在的引用。需要重新绑定时，先查 `pageSpan.from` 的首块。若它为空或无法佐证节点，只在该节点同一文档的 `pageSpan` 内查找真实依据。回退成功时降低 `weight.confidence` 并告警。整个页幅无依据时将该节点标为待补、记录告警，发布的图谱只包含有真实依据的节点及其有效边。
2. **近重复节点合并**：同章标题编辑距离过近或页码区间 IoU > 0.7 的节点合并，防止膨胀出上百碎片。
3. **自环与重边清理**：删 `source === target`；同向重边保留置信度更高者（`hard > soft > related`）。
4. **Kahn 环检测与最小代价剪环**：在 `hard ∪ soft` 子图跑拓扑排序；有环则 Tarjan 找 SCC，在每个 SCC 内按 **剪 soft → 剪最低置信度 hard → 剪跨章且逆页码顺序** 的顺序删边直至无环。被剪边降级为 `related`，`why` 追加"（因形成循环依赖已自动降级，请人工核对）"，并写任务告警。

### 5.7 讲义生成（S8）

**生成契约**：每段必须挂 `evidence`，且 `LectureSection.body` 只写纯文本（不能出现 `#`、`**`、`- ` 等标记——它要直接进 TTS 口播稿）。

**两轮生成 + 代码校验**

```text
第 1 轮：给模型
  - 节点标题、summary、difficulty、nodeType、terms
  - 该节点覆盖的原页块全文（按阅读顺序，去页眉页脚）
  - 该节点的先修节点（仅标题 + 一句话），让模型知道"读者已知什么"
  - 全课程术语表（限制用词，避免同义异名）
  产出：Lecture（不含 sourceCoverage）

第 2 轮（校验）：纯代码
  逐段计算术语命中比例（§3.4），以 J ≥ 0.3 计为有依据
  sourceCoverage < 0.6 → 构造"依据清单 + 未锚定段"，让模型只重写那几段
  仍不达标 → status = 'degraded'，界面标注，允许用户手动编辑

第 3 轮（可选，仅预置课程）：人工抽检
```

**降级**：模型不可用或超预算时，用原页块拼一个"原文大纲"作为降级讲义（`status = 'degraded'`），至少保证学习页不是空白。**这条是 I10 不变量的实现前提**——不能因为讲义生成失败就让用户卡住。分阶段组织可参考 OpenMAIC 的“大纲 → 讲解 → 动作”思路（[docs/upstream-reuse.md](docs/upstream-reuse.md)），但仅允许通过校验的内容成为 `Lecture`，不接入其课堂编辑器、数据库、按设备保存的游标或 Node 文件读取入口。

**成本**：单节点输入约 1500 token、输出约 900 token；60 节点约 15 万 token。

### 5.8 TTS 流水线（S10）

**为什么选 Azure 神经语音为主**：它提供 **WordBoundary 事件**（每个词的起止时间戳），可以精确聚合到句级时间轴，这是"边听边看、当前句高亮"体验的硬前提。绝大多数开源方案只给整段音频。备选火山引擎（中文自然度更好，同样有时间戳），配置在 `TTSClient` 适配层里切换。

```ts
// packages/media/src/tts.ts
export type TaskTier = 'fast' | 'reasoning' | 'verify' | 'vision';

export interface VoiceProfile {
  id: string;                    // 如 'zh-female-warm'
  provider: 'azure' | 'volcengine';
  voiceName: string;             // 具体音色
  rate: number;                  // 0.9–1.2
  pitch?: number;
  style?: string;                // provider 支持的语气，如 'newscast-calm'
}

export interface TTSClient {
  synthesize(
    text: string, profile: VoiceProfile, signal?: AbortSignal,
  ): Promise<{ audio: Uint8Array; format: 'mp3'; wordBoundaries: { text: string; startMs: number; endMs: number }[] }>;
}
```

**时间单位与对齐边界**。provider 回调先在 `packages/media` 内换算。Azure 适配可参考 `speakAI` 的官方 SDK（上游锁定 `1.49.0`）`wordBoundary` 订阅、SSML 构造与分片合并，但须注意上游 `ticks / 10,000,000` 得到秒，本项目使用 `ticks / 10,000` 得到毫秒；`textOffset` 与 `wordLength` 定位口播文本。**不得复用上游基于空白和 ASCII 词元的英文词对齐**——中文须按口播稿句 ID、`textOffset` 与标点聚合成 `AudioAsset.segments`，**缺词边界时严禁伪造精确时间轴**。每片时间从片首算，拼接时加上之前各片的实际音频时长。Vue 只消费 `AudioAsset.segments`，用 `currentTime × 1000` 对齐，倍速（走 `playbackRate`，不进 SSML）和跳句共用同一时间轴。Azure 与火山服务条款须按 §8.2 单独核查。[Azure 词边界事件](https://github.com/microsoft/cognitive-services-speech-sdk-js/blob/06763b75b14cea010a99e2ee1807961a0c4668da/src/sdk/SpeechSynthesisWordBoundaryEventArgs.ts) · [开源选型](docs/upstream-reuse.md)

**流程**

```text
1. 口播稿生成（纯规则 + 少量模型）：
   - 从 Lecture 取 tldr → outline[].body → workedExample.steps → pitfalls → memoryHook
   - 去掉 Markdown 符号；公式用 block.speech 的口语读法
   - 插入引导语："这一节我们讲 CIDR 与子网划分。先说结论：……"
   - 段间插 400 ms 停顿（SSML <break time="400ms"/>）
   - 段首不加"第一点/第二点"之类的序号词，避免听感机械
   - 借鉴 open-notebook 分阶段持久化：讲义、口播稿与音频独立保存，TTS 合成失败仍可取回已生成文本
2. 分片：按句切成 ≤ 200 字的片，p-limit(3) 并行合成
3. 拼接：mp3 帧顺序拼接；时间轴按片偏移累加
4. 句级对齐：WordBoundary 按句 ID、textOffset 与中文标点聚合到句，写入 segments[]（缺词边界不伪造时间）
5. 落库：audio_assets(hash) + 对象存储 audio/<hash>.mp3
6. 通知：SSE 推 asset_ready
```

**缓存与去重**：`hash = sha256(voiceProfileId + 口播稿)`。同一门课的讲义不变就永远不重合成；预置课程可在构建期预生成并随包发布。实测同一段文本跨用户复用率很高——这是把成本压到可控的主要手段。

**预算**：`MAX_TTS_CHARS_PER_COURSE` 默认 12 万字（约 90 分钟音频，Azure 神经语音约 ¥115/百万字符，单课约 ¥14）。超预算时按"主线顺序 + confusion 降序"生成，其余节点 `audio = 'none'`，界面显示"该知识点暂无语音，可点击生成（将占用配额）"。

**异步特性**：TTS 是唯一可能拖慢整体体验的环节（单课 90 分钟音频，串行要约 3–5 分钟）。因此**永远不阻塞图谱交付**，且前端"听讲"按钮带进度环，点开即有首段。

### 5.9 模型适配层与任务级路由

模型选型在比赛期可能因额度、延迟或限流切换，业务代码只调统一接口：

```ts
export interface LLMRequest<T> {
  tier: TaskTier; system: string; user: string;
  schema: z.ZodType<T>;
  temperature?: number; maxTokens?: number; timeoutMs?: number; signal?: AbortSignal;
  images?: { data: Uint8Array; mime: string }[];   // 仅 vision tier
}
export interface LLMResponse<T> {
  data: T; model: string;
  usage: { promptTokens: number; completionTokens: number };
  latencyMs: number;
}
```

| tier | 承担阶段 | 要求 |
| --- | --- | --- |
| `fast` | S2 章节纠偏、S6 题干切分、口播稿润色 | 低延迟低成本 |
| `reasoning` | S3 节点、S4 依赖、S6 分摊、S8 讲义、S9 出题、S11 图表 | 强推理 + 长上下文 |
| `verify` | S9 双通道独立解题 | **必须与出题不同模型或不同温度、且不给答案提示** |
| `vision` | S1 图片图注、公式转 LaTeX | 支持多图输入 |

**降级链与并发**：每 tier 主备 2 个模型（`primary → fallback`）；单任务 `p-limit(4)`；429/5xx 指数退避（1s / 2s / 4s）；主模型连续失败 2 次切备。按任务选择 provider 的工厂组织可参考 `open-notebook`（[docs/upstream-reuse.md](docs/upstream-reuse.md)），并发、切备、预算与校验仍由 `LLMClient` 统一掌控。

### 5.10 图表生成（S11）

**输入**：节点标题、讲义全文、该节点原页文本块、**术语表**、`confusion` 分数与主导因素（例如"闭包深、关系多"→ 更适合流程图；"未掌握且是计算型"→ 更适合对比表）。

**约束（写进 prompt 的硬规则）**

```text
1. 只能使用以下 kind：flow / sequence / state / tree / compare
2. 节点 ≤ 18，边 ≤ 30
3. 每个 label ≤ 18 字，且必须能在【讲义正文】或【原页文本】中找到原词或其直接组合
   允许的例外：仅限连接词"是 / 否 / 超时 / 失败 / 成功 / 开始 / 结束"
4. flow 与 tree 不得成环；state 可含循环（含自环与多节点环）；sequence 的 from/to 必须按时间顺序（未提供 timeOrder 时记 C3 unresolved，提供但未覆盖全部节点时记 C3 violation）
5. 每张图必须给出一句 caption，说明"这张图解释了什么"
6. 必须挂 evidence（至少 1 条），指向支撑这张图的页面
```

**校验（纯代码，不过就重写一轮）**

```text
C1 结构：Zod 通过；节点数/边数/标签长度达标
C2 锚定：label 在原文中命中的比例 ≥ 0.8（按节点加权；例外词不计入分母；全为例外词即分母为 0 时视为不适用，`passed=true, hits=0, total=0, rate=1`，前端显示"锚定不适用"）
C3 拓扑：flow/tree 无环；state 可含循环；compare 只检查 `nodes.group` 列与 `edges=[]` 并豁免孤立点；其余 kind 检查所有 edge 端点存在且无孤立节点（除 legend）
C4 一致性：图里出现的术语必须在该节点 terms 或讲义中出现过
失败 → 把违规项（哪个 label 未锚定、哪条边成环）回填重写一次
再失败 → status = 'degraded'，复用现有 `DiagramSpec`（`kind='compare'`、两列 `group` 为「步骤」「原文依据」、`edges=[]`、`status='degraded'`、节点 ID 按 `step-01` 等稳定排序、`caption` 说明降级原因、`evidence` 指向真实页块）
正常图下注明 `hits/total`（`total=0` 时显示"不适用"）；`force_off`、`force_on` 超预算、`optional` 额度与全低分不自动制图同时生效（沿用 ENGINE-10 排序与预算规则）
```

**课堂白板参考**。OpenMAIC 可从动作序列推导板书状态（`fold.ts`）。S11 借鉴分步组织讲解与动作折叠的思路，输出仍为可回查、可独立校验的 `DiagramSpec`；生成中的绘制指令只作内部中间结果，Vue 学习页展示通过 C1–C4 的图或降级文本。不接入 OpenMAIC 的 React `SlideCanvas`、编辑器、数据库或按设备播放游标；`@openmaic/geometry` 因传递依赖 `svg-pathdata@8.0.0` 要求 Node ≥22.16，仅在几何需求、正确性与 Node 版本升级均获批后才考虑包级引入（见 [docs/upstream-reuse.md](docs/upstream-reuse.md)）。

**布局**：服务端用 elkjs（`layered`，方向 `RIGHT`，间距随节点数自适应）算出坐标写回 `spec.layout`，前端只做渲染与悬浮。同一份坐标也用于服务端导出 SVG（答辩 PPT 与导出用）。

**生成时机**：`diagram: 'required'` 的节点进入 `diagramQueue`，按学习顺序**惰性生成 + 预取 2 个**。用户打开学习页时若图未就绪，显示"正在为你生成图解…"，SSE 完成后原地替换。用户可在学习页点"换一张"，生成变体（`seq+1`，最多 3 张）。

**成本**：单图约 2500 token；24 张约 6 万 token。

### 5.11 题库分级与双通道校验（S9）

```ts
export type QuizTrustTier = 'human_verified' | 'template_generated' | 'ai_dual_verified';

export interface QuizItem {
  id: string; courseId: string; chapterId: string; nodeId: string;
  qtype: 'single_choice' | 'true_false' | 'numeric_fill';
  stem: string;
  options?: { key: 'A' | 'B' | 'C' | 'D'; text: string }[];
  answerKey: string;
  numericTolerance?: number;     // 数值题的绝对容差。省略时在入库前填 max(0.01, abs(标准答案) × 0.01)
  explanation: string;
  evidence: Evidence[];
  trustTier: QuizTrustTier;
  usage: 'diagnostic' | 'inline' | 'selfcheck';   // 【v2.0】微测 / 随堂 / 自检
}
```

- **三级准入**：
  1. `human_verified`：人工审核或开放授权题库，答案 100% 可靠；
  2. `template_generated`：代码参数化模板 + 脚本算精确答案（CIDR 划分、进制转换、调度周转时间等），**计算型节点优先走这条**——它比 LLM 出题可靠得多；
  3. `ai_dual_verified`：通道 A 出题 + 答案键；通道 B **隐藏答案键与解析**，仅凭题干 + 原页文本独立作答；只有两者完全一致才入库。
- **每主线节点至少 1 题**（FR-20；I10 另验可用学习方式）：不达标时优先用模板生成兜底，仍不够则用 `ai_dual_verified` 的近似题并标 `trustTier` 让用户知道。
- **确定性判分**：由服务端调用 `packages/engine/src/grade.ts`，单选/判断比较规范答案键，数值题按 `Math.abs(ans − key) <= tol` 判分。显式绝对容差优先；省略时先按上式补齐再做入库校验。标准答案为 0 时默认容差为 0.01，为 −200 时默认容差为 2。判分全程为纯计算。

---

## 6. 前端交互与 UI 设计

前端位于 `apps/web`，原则改为**"打开就能学"**：默认落到"今天学什么"，点一下就进"怎么学"。

### 6.1 信息架构与路由

| 路由 | 页面 | 职责 |
| --- | --- | --- |
| `/` | 课程列表 | 已有课程卡片（含进度环）+ "新建课程" |
| `/new` | 创建课程 | 拖拽 PPTX/PDF（多文件）、可选粘贴真题/范围/作业、课程名与许可确认 |
| `/c/:id/import/:jobId` | 导入进度 | 阶段进度、节点实时生长预览、Token/字符用量、失败重试 |
| `/c/:id/setup` | 考前设置 | 目标分、考试日期、每日分钟、范围文本 |
| `/c/:id/quiz` | 微测 | 每章 2–3 题，进度条，可跳过并手动初始化 |
| `/c/:id/plan` | **默认主视图** | 今日任务流 + 预计分差距条 + 学习方式徽章 |
| `/c/:id/learn/:nodeId` | **学习页** | 五视图：讲义 / 听讲 / 图表 / 原页 / 练习 |
| `/c/:id/graph` | 依赖画布 | 章级聚合、选中高亮上下游、边编辑与环拦截 |
| `/c/:id/list` | 三档清单 | 主线（含保底）/ 最后冲刺 / 建议暂缓 |
| `/c/:id/settings` | 设置 | 隐私、导出、删除、语音音色、界面偏好 |
| `/eval` | 可行性矩阵与指标 | 答辩用：8 门课的解析/图谱/图表/成本矩阵、ILP 差距、延迟 |

### 6.2 今日任务

- **顶部状态栏**：`当前期望分 → 完成计划后预计分 / 目标分`。`feasible === false` 时醒目告警并提供"增加每日时长 / 降低目标分"快捷入口。
- **变动横幅**：重排后提示"新增 X 项、顺延 Y 项、移出 Z 项"，带详情。
- **任务卡片**：序号、类型标签（前置补课 / 概念学习 / 真题演练 / 保底）、标题、耗时、预期提分、稳健度徽章，**加两个新徽章**：主推荐学习方式（如 `🎧 听 4 分钟` / `✏️ 练 6 分钟` / `📊 看图`），以及资产就绪状态（音频未就绪时显示灰点）。
- **卡片主按钮改为 `开始学习 →`**，直接进学习页；"查看原页证据"降为次要按钮。
- **完成与自检**：标记完成后轻量 Toast："想花 1 分钟做 2 道题确认真会了吗？[开始自检] [先跳过]"，不强迫打断。

### 6.3 学习页（新）

这是 v2.0 最重要的界面。布局为**左中右三栏**，中间是内容区，可切换五视图：

```text
┌──────────────┬───────────────────────────────────────┬──────────────┐
│ 左：节点大纲  │ 中：内容区（五视图切换）                │ 右：辅助面板  │
│              │                                       │              │
│ ● 一句话结论  │  [讲义] [听讲] [图表] [原页] [练习]     │  · 证据（页/块）│
│ ● 分步讲解 1  │                                       │  · 关联真题   │
│ ● 分步讲解 2  │  当前视图的正文                        │  · 术语表     │
│ ● 例题       │                                       │  · 我哪里没懂 │
│ ● 常见误区   │                                       │  · 快捷调参   │
│ ● 记忆锚点   │                                       │              │
│ ● 自检       │                                       │              │
├──────────────┴───────────────────────────────────────┴──────────────┤
│ 底栏：上一节点 / 开始练习 / 标记完成 / 下一节点   ·  已用 4 分 30 秒     │
└─────────────────────────────────────────────────────────────────────┘
```

**关键交互**

- **视图默认值来自二次判定**：`modes[0]` 决定打开哪个视图（`visual` → 图表，`listen` → 听讲，`practice` → 练习）。用户一旦手动切换，本次会话内记住选择。
- **左栏大纲与中间内容联动**：滚动正文时左栏高亮当前段；点左栏跳到对应段。
- **竞态处理**：若图未生成完，图表标签显示加载态；若 `degraded`，标签带"精简版"角标。
- **"我哪里没懂"**：右栏一个输入框 + 3 个预设标签（"符号看不懂"/"步骤跳太快"/"和前面接不上"）。提交后写入 `LearningEvent`，**下次二次判定该节点 `penalty += 0.25`** —— 这是让系统越用越准的反馈回路。
- **离开与恢复**：滚动位置、音频播放位置、当前视图写进 `UserStudyState.progress`，下次进入原地恢复。

### 6.4 听讲模式

```text
┌───────────────────────────────────────────────────────────┐
│  ▶ 00:12 / 04:38     1.0× 1.25× 1.5×     🎙 女声·温和      │
│  ─────────────●───────────────────────────────             │
│                                                            │
│  一句话结论                                                 │  ← 当前句
│  CIDR 把「网络号+主机号」改成任意长度前缀，            │     高亮底色
│  于是子网划分从算术变成了位移运算。                          │
│                                                            │
│  分步讲解 1                                                 │  ← 未读
│  先看 /26 这个写法……                                       │
└───────────────────────────────────────────────────────────┘
```

- 整段讲义作为**字幕**滚动展示，当前句按 `segments[].startMs/endMs` 高亮，`timeupdate` 每 250 ms 比对一次（对齐误差 < 300 ms）。
- 点任意一句跳到该时间点；暂停后点击某句 = 从该句重播；**暂停状态下拖动进度条也须立即更新当前高亮句**（不沿用上游将倍速写入 SSML 的做法）。
- 倍速用 `playbackRate`，不重新合成（不改变音色）。
- 无音频时（`audio = 'none'`）显示"语音未生成，[开始生成]（占用 320 字配额）"。
- **无障碍**：全键盘可操作，`aria-live` 播报当前句切换。

### 6.5 图表画布

- 渲染：`DiagramSpec.layout` 已含坐标，前端用绝对定位 + SVG 连线渲染（不依赖 Vue Flow 也可，复用其交互能力更好）。支持拖拽平移、滚轮缩放、`fit` 按钮。
- 交互：悬浮节点显示 `detail`；点击节点高亮其直接相连的边；右上角"导出 SVG / PNG"、"换一张"。
- 诚实标注：图下方一行小字"本图由 AI 基于课件第 12–14 页生成，已校验 8/9 个标签可对应原文"，附"查看依据"打开证据面板。
- 降级态：`status = 'degraded'` 时渲染为**分步列表 + 对比表**，并说明"这张图的部分内容未能在原文中找到依据，已退化为文字版"。

### 6.6 依赖画布（沿用 v1.1，简化）

- 视觉通道：面积/边框 = 权重，底色 = 掌握度分档，徽章 = 主线顺序，边默认 15% 透明；点节点只高亮其上下游。
- 章级聚合：章权重 `W_C = Σ w_v`；章掌握度 `P_C = (Σ w_v·p_v)/W_C`；跨章硬依赖 ≥ 1 条时绘制章间边并标条数。
- 边编辑：点击边弹浮层显示 `why`/`confidence`/页码，4 个操作（确认 / 切硬软 / 反向 / 删除）+ 新增先修边。成环被拒绝并显示环路径。

### 6.7 证据抽屉（沿用 v1.1 + PPTX 适配）

- **PDF 与 PPTX 统一**：服务端把 PPTX 转为 PDF，由 API 签发 **5 分钟签名 URL** 给前端 PDF.js 直读（D2-4，存储凭据不出服务端；扫描页另取服务端位图），由 Vue 中的 PDF.js 页面和透明 SVG 层共同显示。抽屉按 `docId/page/blocks` 查回同一页的归一化 bbox（PPTX 页号经 PARSE-08 的“可见页 → 渲染 PDF 页号”映射转换，D2-6），映射到该页的 CSS 显示尺寸。缩放与旋转后按同一 viewport 更新覆盖层，设备像素比只用于位图清晰度。重复文本、同页多个框按块 ID 各自定位。
- 使用候选 `@tato30/vue-pdf` 时，以 `loaded` 提供的 `PageViewport` 和 `#overlay` 为接入点。`highlightText` 适用于文本查找，证据框一律以有 bbox 的 `blocks` 为依据。缺少 bbox 的备注只呈现原文和页归属。使用与库匹配的 PDF.js worker（默认入口自带或 `/minimal` 自配同版本 worker），与服务端文本层现用 `pdfjs-dist` 版本及 Node 下限统一核对，并共同验证缩放与设备像素比（见 [docs/upstream-reuse.md](docs/upstream-reuse.md)）。
- `layoutMismatch === true`：不画框，改为"整页渲染 + 右侧块文本列表"，点列表项滚动到对应页并闪烁该段。
- `hasTextLayer === false`（扫描件）：提示"该页无文本层，已为你定位到整页"。
- 三个 Tab：课件原页 / 关联真题与考情 / 因果解释与调参（可调 `minutes`、`weight`、`p`）。

### 6.8 三档清单

- Tab：`主线（含保底）`、`最后冲刺`、`建议暂缓`。
- 一键纳入：先 dry-run，弹出"纳入《XX》需额外 45 分钟（含前置 15 分钟），将挤出《ZZ》（-2.1 分）。确认？"。

---

## 7. API 契约与前后端协议

`apps/api` 为 Fastify 服务，前缀 `/api/v1`，全部接口需登录（`Authorization: Bearer <jwt>`）。

### 7.1 接口清单

| 方法与路径 | 用途 | 请求 | 响应 |
| --- | --- | --- | --- |
| `POST /courses` | 创建课程 | `{ name, licenseAck: true }` | `201 { courseId }` |
| `POST /courses/:id/documents` | 上传课件（multipart） | 文件 + `kind`（`pdf` / `pptx` / `image`）；扫描 PDF 可携带扫描件标记（字段名由 API-01 定） | `202 { docId, uploadUrl? }` |
| `POST /courses/:id/ingest` | 启动解析与图谱管线 | `{ examsText?, scopeText?, homeworkText? }` | `202 { jobId }` |
| `GET /jobs/:jobId/events` | SSE 订阅进度 | `Last-Event-ID` | `text/event-stream` |
| `DELETE /jobs/:jobId` | 取消任务 | — | `204` |
| `GET /courses/:id/graph` | 取图谱 | `?chapter=` | `CourseGraph` |
| `GET /courses/:id/doc-pages` | 取页面布局 | `?docId=&page=`（`page` 为 `DocPage.page`，PPTX 使用可见页序；渲染 PDF 页号由 PARSE-08 映射） | `DocPage` |
| `GET /courses/:id/pages/:docId/:page.png` | 页面位图（CDN 直出） | — | `image/webp` |
| `POST /courses/:id/state` | 写用户状态 | `UserStudyState`（增量） | `200` |
| `POST /courses/:id/plan` | 计算计划（含二次判定） | `{ state, params }` | `Plan` |
| `POST /courses/:id/plan/dry-run` | 改边/纳入预览 | `{ edit }` | `Plan`（dry-run 标记） |
| `GET /courses/:id/lectures/:nodeId` | 取讲义 | — | `Lecture` |
| `POST /courses/:id/lectures/:nodeId/rewrite` | 重写讲义 | `{ reason? }` | `202 { jobId }` |
| `GET /courses/:id/audio/:nodeId` | 取音频与时间轴 | — | `AudioAsset` 或 `202 { jobId }` |
| `POST /courses/:id/audio/:nodeId` | 按需生成音频 | `{ voiceProfileId }` | `202 { jobId }` |
| `GET /courses/:id/diagrams/:nodeId` | 取图表 | `?seq=` | `DiagramSpec` 或 `202` |
| `POST /courses/:id/diagrams/:nodeId` | 按需/换一张 | `{ variant?: boolean }` | `202 { jobId }` |
| `GET /courses/:id/quiz` | 取答前题目，可按返回的 `nodeId` 筛选 | `?usage=&chapter=` | 每项为 `QuizItem` 省略 `answerKey`、`explanation`、`numericTolerance` 后的投影；完整题留在服务端 |
| `POST /courses/:id/events` | 上报学习事件（批量） | `LearningEvent[]` | `204` |
| `POST /grade` | 使用完整答案键和容差在服务端判分 | `{ itemId, answer }` | `{ correct, explanation }` |
| `GET /export` | 全量导出 | — | `application/zip` |
| `DELETE /courses/:id` | 删除课程 | — | `204`（24 h 内物理清除） |
| `GET /health` | 健康检查 | — | `{ status, version }` |

### 7.2 SSE 事件协议

15 秒心跳 `: ping\n\n`，递增 `id` 支持 `Last-Event-ID` 重连：

```text
event: stage
id: 12
data: {"stage":"S3","chapter":"ch_4","status":"running","progress":0.45,"message":"正在抽取第 4 章知识点…"}

event: node_added
id: 13
data: {"node":{"id":"n_cidr","chapterId":"ch_4","title":"CIDR 与子网划分",…}}

event: checkpoint
id: 20
data: {"stage":"S5","payload":{…},"usage":{"prompt":182000,"completion":24000}}

event: asset_ready
id: 41
data: {"kind":"audio","nodeId":"n_cidr","url":"…","durationMs":278000}

event: asset_failed
id: 42
data: {"kind":"diagram","nodeId":"n_dns","reason":"anchor_validation_failed","degraded":true}

event: warning
id: 43
data: {"code":"CYCLE_PRUNED","message":"检测到 1 处循环依赖，已降级为参考关系"}

event: done
id: 60
data: {"courseId":"c_1","stats":{…},"cost":{"tokens":412000,"chars":88000}}
```

**断线续跑**：前端每收到 `checkpoint` 就缓存 `jobId + lastEventId`；重连带 `Last-Event-ID`。模型流中尚未闭合的 JSON 只用于工作进程内解析（须处理跨分片 UTF-8 与同字段重复更新）。每个可发布事件须先完成结构校验和所属课程检查，写入 `job_events` 后按该 job 的递增 `seq` 发给订阅者。**浏览器 IndexedDB 仅作本地缓存，不能充当 `job_events` 重放源**（见 [docs/upstream-reuse.md](docs/upstream-reuse.md)）。重连时重新鉴权，拒绝跨账号访问，只重放该游标之后已提交的事件；15 秒注释心跳不占业务序号。S5 的依赖校验和编辑拒环仍分别按 §5.6、§4.3 执行。

### 7.3 错误码、限流与配额

- **统一错误体**：`{ error: { code, message, retryable, details? } }`。
- **错误码**：`INVALID_PAYLOAD`(400)、`PAYLOAD_TOO_LARGE`(413，单文件 200 MB / 单请求文本 8 MB)、`UNSUPPORTED_FORMAT`(415，如 .ppt 旧格式)、`RATE_LIMITED`(429)、`NOT_FOUND`(404)、`TOKEN_BUDGET_EXCEEDED`(422)、`TTS_BUDGET_EXCEEDED`(422)、`LLM_UPSTREAM_ERROR`(502)、`PARSE_FAILED`(422)。
- **限流**：按用户，`POST /courses` 每天 5 次，`POST /courses/:id/ingest` 每小时 3 次，其余每分钟 60 次。
- **配额**：单用户单月 Token 上限与 TTS 字符上限，环境变量注入；超限返回 422 并说明恢复时间。

---

## 8. 安全、隐私与版权合规

v1.1 的隐私模型建立在"数据不出浏览器"上。改为服务端后这条不再成立，必须重写为**"私有托管 + 可验证的删除 + 明确的第三方告知"**。

### 8.1 版权

- **预置课程包**：必须来自明确允许再分发的开放许可（MIT OCW CC BY-NC-SA、开源教材 CC BY、团队自编或公有领域模拟题）。每个包带 `license.md`（原课程名、作者、原始链接、许可、是否修改），前端课程详情页底部可见署名。**严禁**将校内未授权课件或闭卷真题打入仓库。
- **用户上传课件**：仅本人可见，不进入任何公共索引、不用于训练、不做跨用户推荐；用户删除后 24 h 内物理清除。前端上传页与设置页明示这条。
- **生成物（讲义 / 图表 / 音频）**：随课程私有，不公开分享。导出功能仅供用户本人使用。

### 8.2 数据与隐私的四条边界

1. **账号隔离**：所有查询强制带 `user_id`，数据库层面用行级安全（RLS）兜底，任何跨用户访问直接拒绝。
2. **最小化外发**：只有抽取出的纯文本与图片会发给模型供应商，**原始文件永远不出服务端存储**。预置课程包在构建期生成，运行期不调用任何外部模型。
3. **供应商准入与告知**：
   - 只接入提供零数据留存 / 不用于训练条款的商业 API，清单写在 `docs/privacy.md`；
   - 首次上传前弹出告知框："解析需要把课件中的文字与部分图片发送至 AI 服务（不用于训练）；你的课件仅你可见，可随时删除。"
4. **删除可验证**：`DELETE /courses/:id` 后，行级记录立即软删、对象存储文件异步清理、24 h 内硬删。设置页提供"验证删除"按钮，返回各类资产的残留计数（期望全为 0）。

**日志**：pino `redact` 只记录 `jobId`、阶段、耗时、页数、节点数、token/字符用量，**严禁打印课件原文、真题文本、用户输入**。错误上报同样脱敏。

### 8.3 生成内容的可信边界

这是 v2.0 新增的风险面——讲义、图表、音频都是模型产物，说错了用户没法分辨。

1. **可回查**：讲义每段挂证据，界面上每段右侧有"定位原文"；`sourceCoverage` 低于阈值时显式标注。
2. **图表诚实性**：图下注明"AI 生成，已校验 N/M 个标签可对应原文"，并给"查看依据"。
3. **音频等价于讲义**：口播稿严格派生自讲义，不额外发挥；TTS 界面下方始终展示对应的讲义原文。
4. **不冒充老师**：不生成"老师说……"这类归因；所有生成物统一标注来源与生成时间。
5. **可关闭**：设置里可关掉"AI 讲解"（只留原页 + 题目），供严谨用户使用。

---

## 9. 评估体系与验证方案

### 9.1 金标数据集

- **主金标**：1 门理工课（开放授权《计算机网络》或《操作系统》6–8 章，120–180 页），PPTX 与 PDF 各一份，用于验证解析等价性。
- **双人标注**：先写《标注规范》（`docs/annotation-guide.md`），明确 `hard`（缺前置无法独立解出典型题）/ `soft`（仅帮助直观理解）的边界。两人独立标注核心节点、先修边、30–50 道公开模拟题的考点分摊，计算 Cohen's κ（目标 ≥ 0.70），分歧仲裁后定稿。

### 9.2 离线核心指标

| 维度 | 指标 | 目标 |
| --- | --- | --- |
| **解析** | PPTX 文本块精确率/召回率；备注页召回；坐标合法率；LibreOffice 长宽比失配率 | 文本块两项均 ≥ 98%；备注召回 100%；坐标合法 100%；失配率 ≤ 2% |
| 图谱 | 节点匹配 F1；`hard`/`soft` 边 P/R/F1、反向冲突与可验证合理边精确率 | 节点 F1 ≥ 0.70；双端已配对 `hard` 边反向冲突 = 0；可验证合理边精确率 ≥ 0.75；同时以 `v1` 金标如实纵向汇报 `hard`/`soft` 精确匹配 P/R/F1 与骨干召回率（2026-12-30 裁决选项二；历史 R1–R3 保留原 0.65 门槛 FAIL，公开研究 70%–76% F1 作参照） |
| 映射与证据 | 真题→考点 Top-1/Top-3 命中；证据 bbox 有效率 | 抽检 ≥ 50 题；`blocks` 100% 合法 |
| **讲义** | `sourceCoverage` 均值；人工抽检可读性（5 分制） | 均值 ≥ 0.75；可读性 ≥ 4.0 |
| **图表** | 标签锚定率；一次通过率；降级率；人工"是否有助于理解" | 锚定 ≥ 0.8；一次通过 ≥ 70%；降级 ≤ 15%；有帮助 ≥ 80% |
| **TTS** | 时间轴对齐误差；停顿自然度主观分 | 误差 < 300 ms；主观 ≥ 3.8 |
| 排期 | 贪心 vs HiGHS ILP 最优性差距（均值/P95）；重算 p95 | P95 差距 < 10%；延迟 < 100 ms |
| 权重校准 | 留一年真题（Leave-One-Exam-Out）Spearman 相关 | 报告数值并与人工作者对比 |

### 9.3 小规模用户对照实验

- **样本**：T+3 前招募 9 名同年级学生（未系统复习目标课程），按前置微测分层随机分 3 组。
- **三组**：A（ExamGraph 完整闭环）、B（同一份资料按章节顺序自学）、C（自主安排）。
- **时长**：90 分钟。
- **评测**：30 分钟闭卷小测（题型覆盖全课，不含微测原题），比较**净提分**、**单位小时提分效率**；5 分制问卷（清晰度、信任感、敢不敢按建议暂缓）。
- **【v2.0】新增观察点**：A 组内部分层——只用"讲义+原页" vs 用满"讲义+听讲+图表"，看 TTS 与图表是否真的带来增量（这是答辩时最有说服力的数据）。

### 9.4 多课程可行性矩阵（"大部分课程能不能用"）

这是 v2.0 的硬指标：**不能只在一门计网课上跑通就交付**。

**样本课程（8 门，覆盖不同课件形态）**

| # | 课程 | 学科 | 课件特点 | 验证的目的 |
| --- | --- | --- | --- | --- |
| 1 | 计算机网络 | 工科 | PPTX，图多，协议流程图多 | 主力场景 |
| 2 | 数据结构 | 工科 | PPTX，伪代码 + 示意图 | 算法步骤能否生成流程图 |
| 3 | 线性代数 | 理科 | PPTX，公式极多 | 公式抽取与口语化读法 |
| 4 | 概率论与数理统计 | 理科 | PPTX + PDF 混合 | 计算型节点模板出题 |
| 5 | 微观经济学 | 经管 | PPTX，图表多（供需曲线） | 图表类课件能否生成 `compare` |
| 6 | 生理学 | 医学 | PPTX，大量截图与解剖图 | 纯图片页的 VLM 图注质量 |
| 7 | 法理学 | 文科 | PPTX，纯文字、理论抽象 | 无图无公式、依赖概念串联 |
| 8 | 中国近现代史 | 文科 | 扫描 PDF（无文本层） | OCR 降级路径是否可用 |

**每门课按以下五类逐项记录指标**

```text
解析：幻灯片/页数；文本块数；图片块数；公式块数；表格数；VLM 调用数；解析失败页数
图谱：节点数；边数；孤立节点率；剪环次数
内容：讲义成功率；sourceCoverage 均值；每节点可用题数；图表触发数 / 通过率
成本：端到端耗时（分钟）；Token；TTS 字符数；人民币成本
人工：抽检 10 个节点，按 5 分制打"能否靠平台学懂"
```

**统一计数口径**。PPTX 文本块按页、来源形状和原文与人工标注一对一匹配。重复抽取计入误抽（FP），漏抽计入 FN，分别报告 `TP/(TP+FP)` 与 `TP/(TP+FN)`。每份课件另列块数偏差，人工计数为零时要求实际也为零。

解析失败页率以每个应处理的可见源页为一项。`partial` 单独记录，可交付该页有效内容时计为可用，无法交付时计入失败分子。正常空白页按成功计。CI 的 10% 阈值与本节课程门槛共用这一口径。

**可行性门槛（Go / No-Go，D11 互斥判定顺序：不可用 → 需提示 → 可用）**

| 判定 | 条件 |
| --- | --- |
| **1. 判为不可用** | 解析失败页率 > 30%，或节点数 < 10，或讲义成功率 < 50%，或图谱无法通过 schema/DAG/证据校验，或 L0 主链路无法完成 —— 明确告诉用户原因（如"扫描件质量过低"），并建议换成电子版 PDF |
| **2. 需要提示** | 未达到不可用，但未同时满足严格可用条件，或 `sourceCoverage < 0.6`，或图表降级率 > 30%（含 10–19 个节点、某章 < 3 个可学节点、主线讲义覆盖不足但 ≥ 50%、主线客观题覆盖不足但仍有可用题、解析失败率 10%–30%）；单独计数并在 UI 显示告警，不计入 6/8。例：0 失败页且全节点有讲义的 15 节点课程判为"需提示"，原因写明"节点规模低于 20" |
| **3. 课程级可用** | 节点 ≥ 20；每章 ≥ 3 个可学节点；主线节点 100% 有讲义；主线节点 ≥ 80% 有题；解析失败页 ≤ 10%；`sourceCoverage ≥ 0.6`；图表降级率 ≤ 30%；且 L0 端到端闭环通过 |

**交付线**：8 门课中 **≥ 6 门达到"课程级可用"**（仅"可用"计入 6/8），且每门课都能在 12 分钟内完成"上传 → 拿到讲义"。达不到就回到 §5.3 的解析层补。

---

## 10. 测试策略、CI/CD 与部署

### 10.1 测试金字塔

| 层级 | 工具 | 覆盖重点 |
| --- | --- | --- |
| 单元测试 | Vitest | 引擎（权重融合、掌握度、判分、剪环、装箱边界）、**难懂度打分与分流**、**DiagramSpec 校验器**、**讲义覆盖率计算**、**PPTX 形状遍历**（用 8 个真实样本 + 构造的畸形样本） |
| 性质测试 | Vitest + fast-check | 随机 500 组 DAG 与用户状态，强制断言 I1/I2/I3/I4/I6/I7，I5 按 D8 作诊断并保留超限反例；随机 200 组 confusion 因子，断言分流单调性与 I8 |
| 组件测试 | Vue Test Utils | 任务卡片状态流、学习页五视图切换、听讲高亮跟随、图表降级渲染、边编辑成环拦截、一键纳入预览 |
| 集成测试 | Vitest + Testcontainers | 一条真实 PPTX 走完 S1–S12；断言 I9/I10；断言降级路径（模型超时、Token 超限、LibreOffice 失败） |
| 端到端测试 | Playwright | ① §1.4 的完整学习链路（上传 → 计划 → 学习 → 重排 → 刷新恢复 → 换设备恢复）；② 8 门课抽样各跑一遍导入（只断言产出结构）；③ 删除后无残留；覆盖 Chromium / WebKit |
| 基准测试 | `bench:engine` | 120 节点排期 p95、二次判定 p95、敏感性 40 次抽样耗时 |

**ENGINE-06 基准口径（2026-12-12 授权自主裁决）**

- 固定种子 20261212。节点规模 30/60/120，净预算占全图有效学习成本的 25%/50%/75%，前向边采样概率 0.03/0.15/0.45，组合为 27 工况，边从较早节点指向较晚节点以保持 DAG。预算转换为含缓冲分钟数时向上取整，由正常排期入口扣缓冲。
- 输入生成与有效图构建在计时前完成。排期测量生产 `planSchedule` 的选择、装箱与三档分级。二次判定测量生产 `designPlan`，输入为该工况真实主线和完整有效图，至少有一个有效节点判定。
- 每工况预热 5 次，分别对排期和二次判定计时 100 次。单进程单线程以 `performance.now()` 计毫秒，p50/p95/p99 使用 nearest-rank。SHA256 输入与结果摘要在计时外计算，每次输出核对一致性。
- 门禁拒绝缺失/重复工况、无任务/判定、非有限耗时、样本数不足与不合法分位数。任一 120 节点工况达到 100/200 ms 即失败，根命令退出非零，既有 CI `test-and-bench` 执行同一命令。
- `data/reports/engine-bench.json` 保存完整实测，固定种子复现比对 inputDigest/resultDigest，耗时波动另列。`--check <report>` 可检验边界报告，`--no-write` 用于保持已归档实测产物。

**关键测试用固定样本集**：`data/fixtures/pptx/{8 门课样本}`，每个均为真实公开授权课件，随仓库提供小尺寸版本（各 ≤ 5 MB），保证 CI 可跑。

### 10.2 CI 流水线

前四个 Job 随每次 Push / PR 运行。第五项在主分支或发布前运行，另有一项可选冒烟：

1. `lint-and-typecheck`：`pnpm lint` + `pnpm typecheck` + `pnpm schema:check`（导出漂移阻断）；
2. `test-and-bench`：单元 + 性质 + 基准（排期 p95 ≥ 100 ms 或二次判定 p95 ≥ 200 ms 阻断合并）；
3. `test-parsers`：PPTX + PDF 解析回归（8 门样本，解析失败页 > 10% 阻断）；
4. `build`：`apps/web`、`apps/api`、`libreoffice` 三个镜像；
5. `e2e`（主分支/发布前）：Playwright 完整链路 + Lighthouse（首屏 LCP < 2.5 s）+ axe 无障碍扫描；
6. `bun-smoke`（可选，非阻断）：用 Bun 跑 `packages/*` 单测，验证 runtime-agnostic 承诺。

### 10.3 部署拓扑

```text
Cloudflare Pages / Vercel ── 前端静态资源
        │
        ├─▶ Cloudflare R2 ── 课件原文件 / 位图 / 音频 / SVG
        │
        └─▶ 云容器（Fly.io / Railway / 轻量服务器 + Nginx）
              ├─ api 容器（node:22-alpine）
              ├─ worker 容器（同一镜像，不同命令，可横向扩）
              ├─ postgres 16（托管实例）
              └─ libreoffice 容器（内部网络，仅 worker 可访问）
```

- **SSE 必须关掉代理 buffering**：Nginx 配 `proxy_buffering off; proxy_read_timeout 300s;`，否则进度条会"蹦字"。
- **LibreOffice 隔离**：单独容器 + 单并发锁 + 90 s 超时 + 内存上限 2 GB，防止畸形 pptx 拖垮主进程。若后续批准启用本地 OCR 容器（如 `docling-serve`），同样部署于内部网络、仅 worker 可访问，且不在默认 Compose 启动时下载模型权重。
- **密钥**：模型 Key、TTS Key、数据库连接全部环境变量注入，不入库不入仓。
- **冷启动**：api 容器保持 min 1 实例；比赛演示当天预热。

---

## 11. 实施排期与能力分级

### 11.1 排期（T+12，相较 v1.1 增加 2 天）

范围增加约 40%（PPTX、讲义、TTS、图表、二次判定、可行性矩阵），同时删掉了三个前端 Worker（省下约 0.5 天）。净增 2 天。

| 天 | 主线（工程） | 并行轨道 |
| --- | --- | --- |
| **T1** | Monorepo、`packages/schema`、Postgres 表与 Drizzle 迁移、Docker Compose（pg + silo + libreoffice） | 选定 8 门样本课（下载 + 授权核对）；定稿《标注规范》 |
| **T2** | `packages/docparse`：PDF 行级 + `DocPage` 抽象；**PPTX 形状遍历（文本/表格/备注/图片）** | 标注主金标课程（半自动初抽 + 人工校对） |
| **T3** | PPTX：坐标归一化、阅读顺序推断、LibreOffice 转换链路与失配判定 | 发布用户实验招募帖 |
| **T4** | `packages/engine`：有效图、剪环、闭包贪心、装箱 + fast-check（I1–I7） | 跑通 8 门课解析回归，出第一版解析质量报表 |
| **T5** | 引擎续：敏感性、权重融合、掌握度、判分；**二次判定 + 分流 + I8** | 完成主金标 `graph.json` + `quiz.json` |
| **T6** | `packages/agent` 骨架 + S1–S7 管线 + 任务队列 + SSE | 校准 §1.3 指标；确认实验名单 |
| **T7** | **[检查点 1]** `apps/web` 骨架、课程创建、上传、导入进度页、设置页、微测页 | 用主金标跑 S1–S7，统计 P/R/F1 与耗时 |
| **T8** | **S8 讲义与覆盖率、S9 题库生成与校验**；计划 API 接入二次判定，今日任务显示学习方式徽章 | 第二批用户实验 |
| **T9** | **[检查点 2]** **学习页五视图 + 练习**；依赖画布 + 边编辑 | 完成 4 门课的内容质量抽检 |
| **T10** | **S10 TTS + 听讲模式**；**S11 图表 + 画布**；消费计划的媒体队列 | 剩余用户实验并回收问卷 |
| **T11** | **[检查点 3]** 三档清单、证据抽屉、导出与删除、Playwright 完整链路、无障碍 | 8 门课可行性矩阵跑完，出 `/eval` 数据 |
| **T12** | 压测、回归修复、录 Demo、提交 | 答辩 PPT 与文档一致性 |

**10 天压缩表**（若确定没有 12 天）：合并 T4+T5 为一天（引擎只做 P0 部分，敏感性分析延后）；合并 T2+T3（PPTX 只支持文本 + 表格 + 备注，图片 VLM 延后到 L1）；裁剪 T9 的依赖画布边编辑（只保留查看与"确认/删除"，去掉反向与改类型）。

### 11.2 能力分级（替代 v1.1 的"砍线"）

v1.1 的砍线是"砍掉功能"，结果是演示不完整。v2.0 改为**降级生成方式，保住闭环**：任何档位下，用户都能从上传走到学完，只是内容丰度不同。

| 档位 | 触发条件 | 保留 | 降级方式 |
| --- | --- | --- | --- |
| **L0（必须）** | 任何时候 | 上传 PPTX/PDF → 图谱 → 排期 → 二次判定 → 今日任务 → 学习页 → 讲义 → 练习 → 掌握度 → 重排 | 讲义失败时降级为"原文大纲"；题目不足时降级为"自检式开放题"（不判分） |
| **L1（默认目标）** | 正常进度 | 上述 + 图表（主线 top-12 预生成）+ 听讲（主线预生成） | 图表降级为"分步列表 + 对比表"；音频按需生成而非预生成 |
| **L2（加分）** | 有余力 | 实时按需生成任意节点图表 / 音频；多音色；图表换一张；VLM 图片全覆盖 | — |

**决定档位的检查点**：

- **检查点 1（T7 晚）**：若解析或图谱未打通，立即把 S8 讲义降级为"原文大纲 + 术语表"，先保 L0 闭环，把讲义质量作为 T8–T9 的追击项。
- **检查点 2（T9 晚）**：若学习页或依赖画布超期，砍掉依赖画布的"边反向 / 改类型"（保留确认/删除），把省下的 0.5 天投给学习页——**学习页是 v2.0 的命门，优先于画布**。
- **检查点 3（T11 晚）**：若 TTS 或图表不稳定，切到 L1 的预生成模式：只对主金标课程预生成全部资产，用户上传的课程按需生成并允许失败；**绝不允许因为资产缺失让学习页开天窗**（I10 不变量的意义就在这里）。
