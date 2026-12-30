# ExamGraph v2.0 开源选型与接入边界

2026-12-09 核对，2026-12-10 同步设计落地与解析进度。此文记录上游证据与实现选择；10 项候选的接入边界已同步写入 [examgraph.md](../examgraph.md) 与 [执行清单](../feature_list.json)，产品行为和验收门槛仍以两份主文档为准。已交付的解析、Zod 契约、数据库及测试夹具继续使用。每项试验标明运行范围；本页不充作 feature 验收报告。

## 试验范围

本轮实跑范围是 PPTX 发布包与本地课件。其余候选按上游源码、包清单和许可选型。原有 69 项的 AC、依赖与工时沿用既定基线。引入生产包、复制上游源码或增加容器时，在对应 feature 的范围审核中单列具体版本及义务。

## 候选结论与接入位置

| 候选及核对版本 | 可用的部分 | ExamGraph 的选择与验证边界 |
|---|---|---|
| **pptxtojson 3.0.2** · MIT | 真实形状 ID、组合几何、表格网格、演讲者备注、OMML 转 LaTeX 分支。 | **PARSE-03/04/06/07 已在原生 OOXML 路径上独立实现并归档**（未引入运行时依赖，也未抄录上游代码）。**PARSE-05** 保留其 OMML 分支作离线对照，继续用既有 OOXML 解包、页序与原文取证；实际对照结果见下文。 |
| **TaTo30/vue-pdf 2.3.1** · MIT | `@tato30/vue-pdf` 的 `usePDF`、`VuePDF`、`loaded` 的 `PageViewport` 和 `#overlay`。内置 `highlightText` 按词匹配。 | WEB-15 最值得按包接入。用 `#overlay` 绘制页块框。它精确依赖 `pdfjs-dist@6.5.438`（Apache-2.0），要求 Node ≥22.13，本机 22.20 符合、项目承诺的 `>=22.12.0 <23.0.0` 不符合；且服务端 `apps/api` 已在 PARSE-01 引入 `pdfjs-dist@5.4.624`（兼容 22.12）。采用此版须先批准把项目下限调为 `>=22.13.0 <23.0.0`、核部署并评估前后端版本对齐；否则选已验证兼容 22.12 的 PDF.js 版本。默认入口自带 worker，`/minimal` 自配同版本 worker。未做浏览器或 40 处高亮实测。[组件](https://github.com/TaTo30/vue-pdf/blob/9cf7dac2acb6d09af34a36ea50da8292063044eb/packages/vue-pdf/src/components/VuePDF.vue#L420-L459) · [发布包](https://registry.npmjs.org/@tato30%2Fvue-pdf/2.3.1) · [依赖下限](https://registry.npmjs.org/pdfjs-dist/6.5.438) |
| **bentwnghk/speakAI** · `2e5c821` · Apache-2.0 | 在服务端调用 Azure Speech SDK，订阅 `wordBoundary`、构造 SSML、合并多片时间；React 播放器可参考事件处理。 | MEDIA-01/03 用官方 SDK 做 provider 适配（上游锁定 1.49.0），WEB-12 自己消费句级毫秒时间轴。上游 `ticks / 10,000,000` 得**秒**；我们的边界为 `ticks / 10,000` 得**毫秒**。其词对齐依赖空白和 ASCII 词元，不能直接用于纯中文；按口播稿句 ID、文本偏移和标点归并。缺词边界不得伪造精确时间。上游 speed 进 SSML，用户播放倍速须用 `playbackRate`，暂停时拖动也要立即更新当前句。Azure 服务条款单核。[合成](https://github.com/bentwnghk/speakAI/blob/2e5c82168a39bf0bd74e668a84aa8ec97bd08636/src/lib/tts.ts#L256-L495) · [播放](https://github.com/bentwnghk/speakAI/blob/2e5c82168a39bf0bd74e668a84aa8ec97bd08636/src/components/audio-player.tsx#L49-L145) · [许可](https://github.com/bentwnghk/speakAI/blob/2e5c82168a39bf0bd74e668a84aa8ec97bd08636/LICENSE) |
| **docling-project/docling.rs** · `d64ec5e` · MIT，PDF 子包 MIT AND BSD-3-Clause | 仓库提供 Rust 服务 `docling-serve`、Dockerfile 和 `/v1/convert/file`；PDF JSON 带 `prov`、原始页号和框。可选 OCR、表格、公式增强需对应模型。 | PARSE-01/09 的**首选本地 OCR 试验**。D2 已于 2026-12-09 裁决，PARSE-01 已交付可注入的 `PdfOcrAdapter` 与零文本自动兜底。后续接入只由私有 worker 调用，优先传待识别页或受控服务端副本，保留原文档页号。PDF 的左下原点 pt 与 PPTX 的左上 EMU 属不同坐标系，按每条 provenance 的原点及对应页尺寸转换；一个元素有多页来源时分别绑定。用现行数据结构扫描 PDF 与线代公式页评估，单列 CPU 内存、耗时和实际定位结果；不在默认 Compose 启动时下载权重。生产 OCR 部署、具体模型及许可按固定清单另行审批。[服务契约](https://github.com/docling-project/docling.rs/blob/d64ec5ee46bf943dc4062b461ba11cff48336859/crates/docling-serve/src/openapi.yaml#L457-L498) · [坐标](https://github.com/docling-project/docling.rs/blob/d64ec5ee46bf943dc4062b461ba11cff48336859/crates/docling-core/src/document.rs#L540-L559) · [模型清单](https://github.com/docling-project/docling.rs/blob/d64ec5ee46bf943dc4062b461ba11cff48336859/scripts/install/models_catalog.json) |
| **datalab-to/marker v2.2.1** · `32c374b` | 可作扫描 PDF、表格与公式识别的独立对照；PDF 页索引从 0 起，块框取左上原点。 | 只作 OCR 对照候选。PPTX 先重排为 HTML 并转临时 PDF，新页框不能证明原幻灯片位置。该版本代码 Apache-2.0；模型另有修改版 OpenRAIL-M，含营收/融资门槛和竞争性使用限制，需按实际使用主体与权重逐项审查。未下载权重、未实测中文质量。[转换路径](https://github.com/datalab-to/marker/blob/32c374bfa01fb74e7ded42fa09f80f1a3e7f8a29/marker/providers/powerpoint.py#L73-L122) · [代码许可](https://github.com/datalab-to/marker/blob/32c374bfa01fb74e7ded42fa09f80f1a3e7f8a29/LICENSE) · [模型条款](https://github.com/datalab-to/marker/blob/32c374bfa01fb74e7ded42fa09f80f1a3e7f8a29/MODEL_LICENSE#L49-L59) |
| **Felichz/KnowGraph** · `d1ab8d7` · MIT | `partialJson.js` 从不完整上游响应提取已经闭合的白名单字段，最终产物经 Zod 校验。Kahn 用于布局，能把剩余环中节点补排。 | AGENT-02/API-01/WEB-03 借鉴字段抽取和最终校验。其 SSE 缺少业务 `id` 与持久重放，不能直接接管 §7.2；浏览器 IndexedDB 也不能充当 `job_events`。约束环按 S5 降级，编辑成环仍拒绝。验拆开的 UTF-8、多次收到同一字段、断线后重放与跨账号拒绝。[字段抽取](https://github.com/Felichz/KnowGraph/blob/d1ab8d7300caa04025347229351bd0405c994384/server/ai/partialJson.js#L18-L66) · [上游 SSE](https://github.com/Felichz/KnowGraph/blob/d1ab8d7300caa04025347229351bd0405c994384/server/index.js#L209-L295) · [布局](https://github.com/Felichz/KnowGraph/blob/d1ab8d7300caa04025347229351bd0405c994384/src/logic/topologicalLayout.js#L47-L92) |
| **THU-MAIC/OpenMAIC 1.6.1** · `8cd1f0f` · MIT（含独立许可的子组件和字体） | 核到七个已发布包。`@openmaic/dsl@0.14.0` 定义场景动作，`generation@0.3.37` 可注入模型调用，`geometry@0.1.0` 提供无 DOM 的几何运算。另有 importer、renderer、editor、storage。白板源码可按既有动作推导可重放的展示状态。 | AGENT-08/09、WEB-13 借鉴“大纲→讲解→动作”和动作折叠，仅让通过校验的内容成为 `Lecture` 或 `DiagramSpec`。`generation` 的 Node 主入口读文件，SlideCanvas 是 React 组件。课堂的编辑器、数据库和按设备保存的播放游标不接入。`geometry` 的传递依赖 `svg-pathdata@8.0.0` 要求 Node ≥22.16，几何正确性、Node 版本与实际需求都满足后才考虑包级引入。[DSL](https://github.com/THU-MAIC/OpenMAIC/blob/8cd1f0f759e4dcb0e48f6c786ac4968d62340ad2/packages/@openmaic/dsl/src/index.ts) · [生成入口](https://github.com/THU-MAIC/OpenMAIC/blob/eea56ba2f28e1faa6ac280b0d48634ed093e1389/packages/@openmaic/generation/src/index.ts) · [动作折叠](https://github.com/THU-MAIC/OpenMAIC/blob/8cd1f0f759e4dcb0e48f6c786ac4968d62340ad2/lib/whiteboard/runtime/fold.ts#L171-L251) · [React 渲染器](https://github.com/THU-MAIC/OpenMAIC/blob/632173dee076d7bc329c53d6a4a3c654cc787034/packages/@openmaic/renderer/package.json) |
| **SunnyBoy-y/LearnGraph v0.7** · `99f8c66` · MIT（素材另计） | 确实有先修检查和按日预算排教学任务的实现；图谱编辑有草稿、来源核查和基线版本检查。 | 对 ENGINE-01/WEB-11 借鉴“改动预览→确认→基线冲突处理”。其 Python 路线图可以将未满足先修的任务标为阻塞，且能排超期任务。ExamGraph 仍以有效硬先修、净预算、可行闭包与暂缓解释计算最终任务；现有 `UserEdits` 组合语义见 D4。[图谱改动](https://github.com/SunnyBoy-y/LearnGraph/blob/99f8c66686652153497abbc11d9aac60ba56b3f9/backend/app/services/graph_changes.py#L811-L889) · [排期代码](https://github.com/SunnyBoy-y/LearnGraph/blob/99f8c66686652153497abbc11d9aac60ba56b3f9/backend/app/services/workflow.py#L1852-L2017) |
| **HKUDS/DeepTutor** · `2f3eada` · Apache-2.0 | 中文 prompt 将章节覆盖、引用和概念图结合，再用代码去环、排序和补覆盖。 | 按指定范围仅作 AGENT-03/05/08 的架构与提示词思路参考。按 ExamGraph 自己的 `docId/page/blocks` 验证依据，保留 §5.6 的剪环与降置信度；不移入后端、PDF 工具链、素材或权重。[中文提示](https://github.com/HKUDS/DeepTutor/blob/2f3eada2f7e756d8ff1efa0045722357b6ecd3a6/deeptutor/book/prompts/zh/spine_synthesizer.yaml) · [生成代码](https://github.com/HKUDS/DeepTutor/blob/2f3eada2f7e756d8ff1efa0045722357b6ecd3a6/deeptutor/book/agents/spine_synthesizer.py#L119-L176) · [许可](https://github.com/HKUDS/DeepTutor/blob/2f3eada2f7e756d8ff1efa0045722357b6ecd3a6/LICENSE) |
| **lfnovo/open-notebook** · `ef2ef53` · MIT | 模型工厂按任务选择 provider；播客任务分开保存大纲、逐字稿和音频，合成失败仍可取回文本。 | 按指定范围仅作 AGENT-02、MEDIA-02/03 的模型适配与分阶段失败处理参考。继续使用 pg-boss、现有私有对象存储、`Lecture` 的单讲义口播和句级时间轴。[模型工厂](https://github.com/lfnovo/open-notebook/blob/ef2ef536f0a22af363c03429333af699f0e643ca/open_notebook/ai/models.py#L201-L284) · [播客任务](https://github.com/lfnovo/open-notebook/blob/ef2ef536f0a22af363c03429333af699f0e643ca/commands/podcast_commands.py#L193-L459) |
| **KaTeX 0.19.1** · MIT | `renderToString(tex, { throwOnError: true })` 把 LaTeX 解析成 HTML，解析失败抛错；包内自带 `types/katex.d.ts`。 | PARSE-05 AC2 阶段获批为 `@examgraph/docparse` 的 **devDependency**（2026-12-10）；**2026-12-22 负责人批准**升为 `apps/web` 的运行时依赖（见下方 WEB-08 依赖小节），用于学习页 `LectureView.vue` 公式渲染。以 `trust: false, strict: 'ignore', throwOnError: true` 调用，非法 LaTeX 安全降级为原文。 [发布包](https://registry.npmjs.org/katex/0.19.1) |

## ENGINE-05 测试依赖（2026-12-11 负责人批准）

`@examgraph/engine` 的开发依赖固定 `fast-check@4.11.0`，包声明 MIT，Node 要求 `>=12.17.0`。锁文件固定其唯一传递依赖 `pure-rand@8.4.2`，同为 MIT。实际通过 `pnpm view fast-check version license dependencies engines --json`、`pnpm view pure-rand@8.4.2 license version engines --json` 核对发布元数据。安装包的 LICENSE 与版权声明随依赖保留，分发依赖时保留通知。运行时代码仅使用既有可移植 API。

## WEB-01 依赖（2026-12-13 负责人批准）

- **naive-ui@2.45.3**（MIT，`node>=20`，peer `vue^3`）：`apps/web` 运行时依赖，用于 §6.1 的主题与全局布局。仅消费发布包与公开组件 API，未复制上游源码。
- **@playwright/test@1.66.0**（Apache-2.0，`node>=20`）：`apps/web` 开发依赖，仅用于 WEB-01 的浏览器证据（11 路由、断网 5 秒 SSE 重连、mock 500 toast）。本机下载 Playwright Chromium 1259 headless shell 到用户缓存目录，不入库、不进生产构建。
- 两项均在规格锁定的技术栈内；版本固定由 `pnpm-lock.yaml` 保证，升级须重新核对 Node 下限与 Vue peer 范围。

## WEB-10 依赖（2026-12-21 负责人批准）

- **@vue-flow/core@1.48.2**（MIT，peer `vue ^3.3.0`，Node 要求来自 d3 系 `>=12`）：`apps/web` 运行时依赖，用于 §6.6 依赖画布渲染。仅消费发布包与公开组件 API，未复制上游源码。发布包已标记 deprecated（上游迁移至 `@xyflow/vue`），本项目固定 1.48.2，未来升级另行核对 API/许可。锁文件解析的传递依赖：`@vueuse/core@10.11.1`、`@vueuse/shared@10.11.1`、`@vueuse/metadata@10.11.1`、`vue-demi@0.14.10`、`@types/web-bluetooth@0.0.20`（MIT），`d3-drag@3.0.1`、`d3-zoom@3.0.1`、`d3-selection@3.0.1`、`d3-interpolate@3.0.2`、`d3-color@3.1.1`、`d3-dispatch@3.0.2`、`d3-ease@3.0.2`、`d3-timer@3.0.2`、`d3-transition@3.0.2`（ISC）。`pnpm-workspace.yaml` 的 `allowBuilds` 允许 `vue-demi` 的既有 postinstall（仅切换 Vue 2/3 入口，Vue 3 默认入口生效）。
- **elkjs@0.12.2**（`EPL-2.0 OR GPL-3.0-or-later`，双许可双选一，无运行时传递依赖）：`apps/web` 运行时依赖，按 §6.6/§5.10 以 layered/RIGHT 布局计算坐标；仅按发布包未修改使用，保留上游 LICENSE 与版权声明，不复制或改写其源码。若后续分发方式变化或需改包，重新评估许可义务。
- 两项均在规格锁定的技术栈内；版本固定由 `pnpm-lock.yaml` 保证，升级须重新核对 Node 下限、Vue peer 范围、传递依赖与许可。

## WEB-08 依赖（2026-12-22 负责人批准）

- **katex@0.19.1**（MIT，锁文件已有，仅依赖 `commander@^15.0.0`，无 Node 下限抬高，自带 `types/katex.d.ts` 与 `dist/katex.min.css`）：`apps/web` 运行时依赖，用于 §6.3/§3.4 学习页讲义视图的 `section.formula` 与 `workedExample.steps[].formula` 渲染。调用参数固定 `{ throwOnError: true, strict: 'ignore', trust: false }`，禁用 HTML/URL 信任扩展；渲染异常时安全降级显示原始公式文本。已核对 `.tmp/workflow/agent08/lectures.json` 全部 120 条实跑公式（18 段公式 + 102 例题步骤公式）零报错。

## WEB-15 依赖（2026-12-22 负责人批准 · 方案 B）

- **pdfjs-dist@5.4.624**（Apache-2.0，复用锁文件与 `apps/api` 已使用的同版本，兼容项目 `node >=22.12.0 <23.0.0` 下限，**未**引入 `@tato30/vue-pdf@2.3.1` / `pdfjs-dist@6.5.438`，无需调高 Node 下限）：`apps/web` 运行时依赖，由 `apps/web/src/components/EvidenceDrawer.vue` 按需动态加载主模块及同版本 worker（`pdfjs-dist/build/pdf.worker.min.mjs?url`），使用 `<canvas>` + 归一化 bbox 透明 `<svg>` 覆盖层实现 §6.7 证据抽屉。仅消费发布包公开 API，未复制上游源码，保留 LICENSE 与版权声明。

## API-04 依赖复用（2026-12-24 负责人批准）

- **fflate@0.8.4**（MIT，无运行时传递依赖，复用锁文件与 `packages/docparse` 已使用的同版本）：声明为 `apps/api` 运行时依赖，用于 `GET /api/v1/export` 全量 zip 导出（二进制文件 STORE 零压缩、JSON deflate）。零新增包进入 `pnpm-lock.yaml`，保留上游 LICENSE 与版权声明。

## WEB-12 测试依赖（2026-12-25 负责人批准）

- **@axe-core/playwright@4.14.1**（MPL-2.0，仅 `apps/web` devDependency，`engines.node >= 22.12.0`，符合项目 `>=22.12.0 <23.0.0` 下限；唯一运行时传递依赖 `axe-core@~4.14.1`，MPL-2.0）：仅用于 Playwright E2E 对听讲模式执行 WCAG 2.1 AA 无障碍与对比度扫描（`examgraph.md` §1.3、§10.1）。未进入生产构建，未修改上游源码，保留许可证声明。

## AGENT-09 依赖复用（2026-12-25 负责人批准）

- **elkjs@0.12.2**（`EPL-2.0 OR GPL-3.0-or-later`，双许可双选一，无运行时传递依赖，复用锁文件与 `apps/web` 已使用的同版本）：声明为 `packages/media` 运行时依赖，供服务端 `layoutDiagramSpec`（`layered`/`RIGHT` 自适应间距）与 `renderDiagramSvg` 导出共用。零新增包版本进入 `pnpm-lock.yaml`，仅按发布包未修改调用，保留上游 LICENSE 与版权声明。
- `@examgraph/agent` 新增工作区依赖 `@examgraph/media: workspace:*`，以复用 `MEDIA-04` 校验器与 `layout`/`svg` 能力。

## QA-01 测试依赖（2026-12-26 Codex 代负责人书面批准）

- **testcontainers@11.11.0** 与 **@testcontainers/postgresql@11.11.0**（均为 MIT，未声明更高 Node 下限，兼容项目 `>=22.12.0 <23.0.0`；未采用要求 `node >= 22.22` 的 `12.2.4`）：仅作为根工作区测试专用 `devDependency`（精确版本固定，绝不进入生产运行时依赖），用于 `QA-01 AC4` 在隔离 `postgres:16-alpine` 容器内执行真实 PPTX `S1–S12` 与故障注入集成测试（`examgraph.md §10.1`）。保留上游 LICENSE 与版权声明。

## QA-02 测试依赖（2026-12-30 Codex 裁决 #3 §3 批准）

- **@lhci/cli@0.15.1**（Apache-2.0，未声明更高 Node 下限，兼容项目 `>=22.12.0 <23.0.0`；未采用要求 `node >= 22.19.0` 的 `0.17.0`）：仅作为根工作区测试专用 `devDependency`（精确版本固定，绝不进入生产运行时依赖），不额外单独添加 `lighthouse`，用于 `QA-02 AC2` 对预置课首屏执行 Lighthouse CI `LCP < 2.5s` 校验（`examgraph.md §10.2`）。复用已有 `@axe-core/playwright@4.14.1` 执行 `AC1` 无障碍扫描。保留上游 LICENSE 与版权声明。

## 扫描 PDF 本地 OCR 适配器（2026-12-30 项目负责人批准方案 A）

- **Tesseract OCR CLI（本机 `v5.5.0`，Apache-2.0）** + 既有 `examgraph-libreoffice` 容器内置 **`pdftoppm`（Poppler，GPL）**：零新增 npm 依赖、零新增容器镜像、零外部云 LLM 费用；仅由 `apps/api/src/adapters/tesseract-ocr.ts` 对无文本层扫描 PDF 页面按需调用，解析 TSV 行级文本与真实归一化坐标（支持 `chi_sim+eng`）。未安装 `tesseract` 或设置 `OCR_DISABLE=1` 时安全降级为 `ocr_degraded`。

## 许可与发布

采用发布包时核对实际安装版本、传递依赖及其许可。移植具体源码或提示词时固定源文件与提交，保留适用的版权、许可证、NOTICE 和改动说明。只借鉴公开行为的项目在记录中标为“参考”。OCR 的代码、模型权重和商业服务分别核对；课件本身的再分发权仍按 §8.1 判断。

## 实施顺序

| 批次建议 | 前置与交付 | 决策证据 |
|---|---|---|
| **已完成**：PARSE-01/02/03/04/06/07 | 原生 OOXML 形状/表格/备注/阅读顺序/EMU 归一化与失配判定、宿主 `pdfjs-dist@5.4.624` PDF 解析与 `PdfOcrAdapter` 注入接口均已归档（未引入 `pptxtojson`）。 | 208 页 1478 单元 P/R=1.0000；25/25 有效备注逐字匹配；1709 个可绘块全在 `[0,1]`；Zod 与 32 份 JSON Schema 零漂移（见 [qa_reports/INDEX.md](../qa_reports/INDEX.md)）。 |
| 解析收尾批次：PARSE-05 / PARSE-08 / PARSE-10 → PARSE-09 → PARSE-11 | 公式 OMML 对照与 vision 注入、LibreOffice 渲染与 D2-6 页号映射、图片 VLM 图注、五类失败/降级（含可选本地 `docling-serve` OCR 试验）与 8 门解析回归矩阵。 | OMML 召回 ≥80%、LibreOffice 90s 超时/单并发/失配写回、VLM 触发与上限 120、8 门逐课失败页率 ≤10%。生产 OCR 部署与模型权重许可另行审批。 |
| 引擎与编辑批次：ENGINE-01..11 / WEB-11 | 有效图、编辑预览/基线冲突（参考 LearnGraph）、闭包贪心、装箱、二次判定与敏感性。 | 500 组 I1/I2/I3/I4/I6/I7 强制性质测试及 I5 预算单调性诊断、200 组 I8、120 节点 p95 <100 ms / <200 ms；排期严格沿用 §4.4–§4.5。 |
| 到证据抽屉批次接 PDF 渲染 | WEB-15 消费 PARSE-08 渲染件与 D2-6 映射、D2-4 的 5 分钟私有 PDF 签名 URL、PARSE-07 比例校验；先审批 `@tato30/vue-pdf@2.3.1`（Node ≥22.13 与前后端 `pdfjs-dist` 对齐）或选兼容 22.12 的方案。 | 同一页重复文本、多个证据块、缩放/旋转、扫描/失配/转换失败降级；40 处人工定位 ≥90% 继续有效。 |
| 到听讲批次接合成与播放 | MEDIA-01/02 → MEDIA-03 → WEB-12。借鉴 speakAI 事件接线与 open-notebook 分阶段持久化，在服务端统一毫秒时间轴、合成顺序与缓存，浏览器消费 `AudioAsset.segments`。 | 对两个 provider 分别录得真实词边界与音频；缺词边界禁伪造时间。用跨片句、中文标点停顿、前端 `playbackRate`、暂停拖动及跳句检验 <300 ms 对齐；未命中 <3 s、命中 <300 ms 起播另测。 |
| 生成和流式交付沿用原批次 | AGENT-01..09、API-01..03、WEB-03/13 按实际阶段接入（参考 KnowGraph 字段抽取、DeepTutor 中文提示与去环、OpenMAIC 分阶段与动作折叠、open-notebook 模型工厂）。 | 模型分片不占可重放序号，IndexedDB 不充当 `job_events`；SSE 隔离、断线补发、UTF-8 拆分、证据回查与 C1–C4 分别取证。`@openmaic/geometry` 须满足 Node ≥22.16 与需求审批。 |

### 先接哪一端

原页从一个带页尺寸、旋转和稳定块 ID 的 `DocPage` 正向渲染（私有 PDF 按 D2-4 走 5 分钟签名 URL，PPTX 页号按 D2-6 走 PARSE-08 映射）。缺渲染件时用原文列表，比例失配时给整页与块列表，扫描页整页定位，备注（无 bbox）只定位到所属页及备注文本。TTS 从同一份 `Lecture` 生成口播稿（与讲义独立落库），在 worker 将 provider 的计量单位换成毫秒，聚合成 `AudioAsset.segments`。各资产在 `apps/api` 鉴权，Vue 使用本项目的页块和句 ID 恢复位置。D2 已落地，共享音频授权引用/删除仍待 D6（其余 D4–D11 见 handoff），缓存命中不能跳过课程归属校验。[待裁决事项（D4–D11）](handoff.md#仍需负责人裁决) · [音频契约](../packages/schema/src/audio.ts)

## 仍由 ExamGraph 负责的部分

`packages/engine` 中的闭包选择、1-swap、预算装箱、多信号权重、带种子的敏感性和排期后二次判定共用同一份有效约束图。`packages/eval` 才调用 HiGHS，比较时固定候选集、净预算与收益函数。评估保留 120 节点排期 p95 <100 ms、二次判定 p95 <200 ms、最优性差距 P95 <10% 的目标。当前引擎和基准仍是占位，上游学习路线及白板的拓扑布局均不能证明这些目标。[引擎规格 §4](../examgraph.md#4-规划引擎设计) · [现有基准入口](../packages/engine/bench/run.ts)

## PPTX：复用形状计算，保留证据身份

核验版本为 npm `pptxtojson@3.0.2`，MIT，提交 `d8d30e192bbebb550496a0e38db020407598bbfb`。校验了发布 tarball 的 SHA-512，并比对 `dist/index.js.map` 中的 `src/pptxtojson.js` 与该提交，正文相同。发布包使用 JSZip、txml、tinycolor2，入口一次解析整个文档，输出面向显示。直接加入 `packages/docparse` 会引入第二套 ZIP/XML 处理路径。[发布元数据](https://registry.npmjs.org/pptxtojson/3.0.2) · [源代码与依赖](https://github.com/pipipi-pikachu/pptxtojson/blob/d8d30e192bbebb550496a0e38db020407598bbfb/package.json) · [MIT 许可](https://github.com/pipipi-pikachu/pptxtojson/blob/d8d30e192bbebb550496a0e38db020407598bbfb/LICENSE)

### 本地对照结果

使用 Node `22.20.0`，直接从已发布的 `dist/index.cjs` 取 `parse`，传入文件的精确 `ArrayBuffer`，设置 `imageMode/videoMode/audioMode = 'none'`。从可信目录调用，只读课件。首先用标准库独立读取 PPTX 中的 OOXML，再比对返回结果。

| 输入 | 原文真值 | 发布包的实际结果 |
|---|---|---|
| `out-of-order`、临时隐藏页对照 | `p:sldIdLst` 为 10、2、1。仅在副本的 slide2 根上设 `show="0"`，可见页应为 10、1 | 原件按 10、2、1 正确输出；隐藏页对照仍输出三页。同一副本走 ExamGraph `readSlideOrder` 得 10、1，另列隐藏的 slide2。 |
| `empty-slide`、`minimal`、`notes-heavy`、`cjk-fonts` | 空页无形状，后三个夹具分别有 1、3、1 个有效备注页 | 空页保留且 `elements` 长度为 0；五条备注均有内容，返回 `slide.note` 带 HTML。`cjk-fonts` 返回原生 ID 2、3、4，表格为 3×3。 |
| 原始 `mixed-shapes` 与补全子坐标的临时副本 | 第 2 页组有 `off/ext`，省略 `chOff/chExt`；第 1 页表格 4 行 3 列 | 原件整次 `parse` 抛 `Cannot read properties of undefined (reading 'attrs')`。仅给组补齐同一坐标系下的 `chOff/chExt` 后，得到 2 页、12 个单元格及组子形状 6、7；备注的引号以 `&quot;` 输出。同页 ID 9 的正文 `SYN → SYN+ACK → ACK` 以 `type: 'shape'` 返回，仅筛 `text` 会漏抽。原夹具保留。 |
| 额外平移/缩放对照 | 组原点 (100,50) pt，子原点 (40,20) pt，两轴缩放 2。两个孩子的页内 `(x,y,w,h)` 真值为 `(120,130,60,30)`、`(200,70,40,20)` | 返回的**组内**坐标为 `(20,80,60,30)`、`(100,20,40,20)`。加组原点后逐项相等。这是单层无旋转的对照，旋转、翻转与嵌套仍须独立验证。 |
| 四份仓库真实 PPTX（计网、微观、生理、概率） | 原始 slide 部件数依次为 144、12、13、39。另直接清点非空 body 占位备注部件数为 0、12、13、0 | 四份均返回，页数相同，共 208 页。有非空备注的返回页数也是 0、12、13、0。计网的 112 个有字备注部件只含 `sldNum`，概率的 3 个是 `<number>` 编号占位。两者均不能计作老师的口述备注。这一试验没有人工逐块标注，也没有解码图片或统计解析准确率。 |

运行原件可在临时目录解开并校验发布包，在仓库根目录执行下列命令。第一项参数替换成解包后的绝对路径。合成输入、可见页真值及真实样本清单均在仓库中。[夹具定义](../packages/docparse/src/testing/fixtures.ts) · [八门样本清单](../data/fixtures/pptx/manifest.json)

```bash
node -e '
  const fs = require("node:fs");
  const { parse } = require(process.argv[1]);
  async function compare() {
    for (const file of process.argv.slice(2)) {
      try {
        const b = fs.readFileSync(file);
        const exact = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
        const out = await parse(exact, { imageMode: "none", audioMode: "none", videoMode: "none" });
        console.log(file, out.slides.length, out.slides.map(page => page.elements.length));
      } catch (err) {
        console.log(file, err.message);
        process.exitCode = 1;
      }
    }
  }
  compare();
' "/absolute/path/package/dist/index.cjs" data/fixtures/pptx/{out-of-order,empty-slide,notes-heavy,mixed-shapes}.pptx
```

复现隐藏页时，只在 `out-of-order.pptx` 的临时副本上给 `ppt/slides/slide2.xml` 的 `p:sld` 加 `show="0"`。复现组合坐标时，复制 `mixed-shapes.pptx`，仅修改 slide2 中 ID 5 的 `p:grpSpPr/a:xfrm` 与其子元素。使用 `1 pt = 12,700 EMU`，将组的 off/ext 置为 `(100,50)/(500,250)`、chOff/chExt 为 `(40,20)/(250,125)`，两个子元素 off/ext 置为 `(50,60)/(30,15)`、`(90,30)/(20,10)`。对比返回的 `group.left/top + child.left/top` 及子元素宽高即可重算表中数值。该算法只用于此无旋转对照。

### 接入责任（含落地状态）

- **PARSE-03、PARSE-07（✅ 已独立实现并归档）**：在 `packages/docparse/src/pptx/{shapes,normalize}.ts` 与 `mismatch.ts` 中以纯 TS 2D 仿射矩阵独立实现了组合坐标、翻转/旋转、嵌套组、表格网格与 EMU 归一化，基于 PARSE-02 的 `SlideRef.path` 处理可见页，未引入 `pptxtojson` 运行时依赖也未抄录上游代码；子坐标缺失走局部 warning / partial 路径不中断整课。实测 4 门真实 PPTX 共 208 页 1478 文本单元 P/R = 1.0000、1709 个可绘块坐标全在 `[0,1]`。[页序实现](../packages/docparse/src/pptx/order.ts) · [形状实现](../packages/docparse/src/pptx/shapes.ts) · [上游组变换参考](https://github.com/pipipi-pikachu/pptxtojson/blob/d8d30e192bbebb550496a0e38db020407598bbfb/src/pptxtojson.js#L640-L731)
- **PARSE-04、PARSE-06（✅ 已独立实现并归档）**：从 `cNvPr` 和真实表格行列生成 `spN` / `spN!rRcC`，按 §3.2 规则（桶内 x 升序 + 并查集视觉行合并）重排；原文与备注直接读 `a:t`，备注保留在 `DocPage.blocks` 中专用 `order=-1` 且省略 `bbox`（D1 + D2-1）。实测 208 页中 25/25 有效备注逐字匹配，183 无正文备注页无误报。[备注实现](../packages/docparse/src/pptx/notes.ts) · [阅读顺序实现](../packages/docparse/src/pptx/reading-order.ts) · [上游备注参考](https://github.com/pipipi-pikachu/pptxtojson/blob/d8d30e192bbebb550496a0e38db020407598bbfb/src/pptxtojson.js#L382-L460)
- **PARSE-05、PARSE-11（待开发）**：原公式、图片关系与证据仍归 docparse。上游的 OMML 转 LaTeX 分支可作 PARSE-05 离线对照，保留 v2.0 的 `m:t` 线性原文、vision 读法和超时回退。PARSE-11 回归须继续守住 200 张真实可见幻灯片文本块 precision/recall 各 ≥98%、逐课计数偏差 <10%、备注 100% 与逐课失败页率 ≤10% 的门槛。[上游公式分支](https://github.com/pipipi-pikachu/pptxtojson/blob/d8d30e192bbebb550496a0e38db020407598bbfb/src/pptxtojson.js#L600-L637)

## AGENT-01/02 依赖与导出（2026-12-12 负责人批准）

- `@examgraph/agent` 直接依赖 `p-limit@3.1.0`、`zod@4.6.7`，均 MIT，沿用锁文件已有版本，保留发行包许可证与版权声明。p-limit 的既有传递依赖 `yocto-queue@0.1.0` 同为 MIT。
- `@examgraph/api` 新增既有工作区 `@examgraph/docparse` 依赖，复用既有 pg-boss、pg、Drizzle。
- agent 增量导出模型调用、路由、预算、Step 和编排契约。docparse 增量提供按页/块提取 PPTX 图片字节及 MIME 的 `pptxImages`，沿用既有 OOXML 遍历及 fflate。
- 本批未复制上游源码。两 feature 的最终独立验收为 round 2，各 AC 全 PASS，见 QA 索引。
