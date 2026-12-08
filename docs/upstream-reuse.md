# ExamGraph v2.0 开源选型与接入边界

2026-12-09 核对。此文记录上游证据与实现选择。产品行为和验收门槛以 [examgraph.md](../examgraph.md) 和 [执行清单](../feature_list.json) 为准。已交付的页序、Zod 契约、数据库及测试夹具继续使用。每项试验标明运行范围；本页不充作 feature 验收报告。

## 试验范围

本轮实跑范围是 PPTX 发布包与本地课件。其余候选按上游源码、包清单和许可选型。原有 69 项的 AC、依赖与工时沿用既定基线。引入生产包、复制上游源码或增加容器时，在对应 feature 的范围审核中单列具体版本及义务。

## 候选结论与接入位置

| 候选及核对版本 | 可用的部分 | ExamGraph 的选择与验证边界 |
|---|---|---|
| **pptxtojson 3.0.2** · MIT | 真实形状 ID、组合几何、表格网格、演讲者备注。 | PARSE-03/04/07 选择性移植或借鉴计算，继续用既有 OOXML 解包、页序与原文取证；实际结果见下文。 |
| **TaTo30/vue-pdf 2.3.1** · MIT | `@tato30/vue-pdf` 的 `usePDF`、`VuePDF`、`loaded` 的 `PageViewport` 和 `#overlay`。内置 `highlightText` 按词匹配。 | WEB-15 最值得按包接入。用 `#overlay` 绘制页块框。它精确依赖 `pdfjs-dist@6.5.438`（Apache-2.0），要求 Node ≥22.13，本机 22.20 符合、项目承诺的 22.12 不符合。采用此版须先批准把项目下限调为 `>=22.13.0 <23` 并核部署；否则选已验证兼容 22.12 的 PDF.js 版本。默认入口自带 worker，`/minimal` 自配同版本 worker；与服务端文本层使用的版本一起核对。未做浏览器或 40 处高亮实测。[组件](https://github.com/TaTo30/vue-pdf/blob/9cf7dac2acb6d09af34a36ea50da8292063044eb/packages/vue-pdf/src/components/VuePDF.vue#L420-L459) · [发布包](https://registry.npmjs.org/@tato30%2Fvue-pdf/2.3.1) · [依赖下限](https://registry.npmjs.org/pdfjs-dist/6.5.438) |
| **bentwnghk/speakAI** · `2e5c821` · Apache-2.0 | 在服务端调用 Azure Speech SDK，订阅 `wordBoundary`、构造 SSML、合并多片时间；React 播放器可参考事件处理。 | MEDIA-01/03 用官方 SDK 做 provider 适配（上游锁定 1.49.0），WEB-12 自己消费句级毫秒时间轴。上游 `ticks / 10,000,000` 得**秒**；我们的边界为 `ticks / 10,000` 得**毫秒**。其词对齐依赖空白和 ASCII 词元，不能直接用于纯中文；按口播稿句 ID、文本偏移和标点归并。缺词边界不得伪造精确时间。上游 speed 进 SSML，用户播放倍速须用 `playbackRate`，暂停时拖动也要立即更新当前句。Azure 服务条款单核。[合成](https://github.com/bentwnghk/speakAI/blob/2e5c82168a39bf0bd74e668a84aa8ec97bd08636/src/lib/tts.ts#L256-L495) · [播放](https://github.com/bentwnghk/speakAI/blob/2e5c82168a39bf0bd74e668a84aa8ec97bd08636/src/components/audio-player.tsx#L49-L145) · [许可](https://github.com/bentwnghk/speakAI/blob/2e5c82168a39bf0bd74e668a84aa8ec97bd08636/LICENSE) |
| **docling-project/docling.rs** · `d64ec5e` · MIT，PDF 子包 MIT AND BSD-3-Clause | 仓库提供 Rust 服务 `docling-serve`、Dockerfile 和 `/v1/convert/file`；PDF JSON 带 `prov`、原始页号和框。可选 OCR、表格、公式增强需对应模型。 | PARSE-01/09 的**首选本地 OCR 试验**。只由私有 worker 调用，优先传待识别页或受控服务端副本，保留原文档页号。PDF 的左下原点 pt 与 PPTX 的左上 EMU 属不同坐标系，按每条 provenance 的原点及对应页尺寸转换；一个元素有多页来源时分别绑定。用现行数据结构扫描 PDF 与线代公式页评估，单列 CPU 内存、耗时和实际定位结果；不在默认 Compose 启动时下载权重。具体模型及许可按固定清单再核。D2 待裁决。[服务契约](https://github.com/docling-project/docling.rs/blob/d64ec5ee46bf943dc4062b461ba11cff48336859/crates/docling-serve/src/openapi.yaml#L457-L498) · [坐标](https://github.com/docling-project/docling.rs/blob/d64ec5ee46bf943dc4062b461ba11cff48336859/crates/docling-core/src/document.rs#L540-L559) · [模型清单](https://github.com/docling-project/docling.rs/blob/d64ec5ee46bf943dc4062b461ba11cff48336859/scripts/install/models_catalog.json) |
| **datalab-to/marker v2.2.1** · `32c374b` | 可作扫描 PDF、表格与公式识别的独立对照；PDF 页索引从 0 起，块框取左上原点。 | 只作 OCR 对照候选。PPTX 先重排为 HTML 并转临时 PDF，新页框不能证明原幻灯片位置。该版本代码 Apache-2.0；模型另有修改版 OpenRAIL-M，含营收/融资门槛和竞争性使用限制，需按实际使用主体与权重逐项审查。未下载权重、未实测中文质量。[转换路径](https://github.com/datalab-to/marker/blob/32c374bfa01fb74e7ded42fa09f80f1a3e7f8a29/marker/providers/powerpoint.py#L73-L122) · [代码许可](https://github.com/datalab-to/marker/blob/32c374bfa01fb74e7ded42fa09f80f1a3e7f8a29/LICENSE) · [模型条款](https://github.com/datalab-to/marker/blob/32c374bfa01fb74e7ded42fa09f80f1a3e7f8a29/MODEL_LICENSE#L49-L59) |
| **Felichz/KnowGraph** · `d1ab8d7` · MIT | `partialJson.js` 从不完整上游响应提取已经闭合的白名单字段，最终产物经 Zod 校验。Kahn 用于布局，能把剩余环中节点补排。 | AGENT-02/API-01/WEB-03 借鉴字段抽取和最终校验。其 SSE 缺少业务 `id` 与持久重放，不能直接接管 §7.2；浏览器 IndexedDB 也不能充当 `job_events`。约束环按 S5 降级，编辑成环仍拒绝。验拆开的 UTF-8、多次收到同一字段、断线后重放与跨账号拒绝。[字段抽取](https://github.com/Felichz/KnowGraph/blob/d1ab8d7300caa04025347229351bd0405c994384/server/ai/partialJson.js#L18-L66) · [上游 SSE](https://github.com/Felichz/KnowGraph/blob/d1ab8d7300caa04025347229351bd0405c994384/server/index.js#L209-L295) · [布局](https://github.com/Felichz/KnowGraph/blob/d1ab8d7300caa04025347229351bd0405c994384/src/logic/topologicalLayout.js#L47-L92) |
| **THU-MAIC/OpenMAIC 1.6.1** · `8cd1f0f` · MIT（含独立许可的子组件和字体） | 核到七个已发布包。`@openmaic/dsl@0.14.0` 定义场景动作，`generation@0.3.37` 可注入模型调用，`geometry@0.1.0` 提供无 DOM 的几何运算。另有 importer、renderer、editor、storage。白板源码可按既有动作推导可重放的展示状态。 | AGENT-08/09、WEB-13 借鉴“大纲→讲解→动作”和动作折叠，仅让通过校验的内容成为 `Lecture` 或 `DiagramSpec`。`generation` 的 Node 主入口读文件，SlideCanvas 是 React 组件。课堂的编辑器、数据库和按设备保存的播放游标不接入。`geometry` 的传递依赖 `svg-pathdata@8.0.0` 要求 Node ≥22.16，几何正确性、Node 版本与实际需求都满足后才考虑包级引入。[DSL](https://github.com/THU-MAIC/OpenMAIC/blob/8cd1f0f759e4dcb0e48f6c786ac4968d62340ad2/packages/@openmaic/dsl/src/index.ts) · [生成入口](https://github.com/THU-MAIC/OpenMAIC/blob/eea56ba2f28e1faa6ac280b0d48634ed093e1389/packages/@openmaic/generation/src/index.ts) · [动作折叠](https://github.com/THU-MAIC/OpenMAIC/blob/8cd1f0f759e4dcb0e48f6c786ac4968d62340ad2/lib/whiteboard/runtime/fold.ts#L171-L251) · [React 渲染器](https://github.com/THU-MAIC/OpenMAIC/blob/632173dee076d7bc329c53d6a4a3c654cc787034/packages/@openmaic/renderer/package.json) |
| **SunnyBoy-y/LearnGraph v0.7** · `99f8c66` · MIT（素材另计） | 确实有先修检查和按日预算排教学任务的实现；图谱编辑有草稿、来源核查和基线版本检查。 | 对 ENGINE-01/WEB-11 借鉴“改动预览→确认→基线冲突处理”。其 Python 路线图可以将未满足先修的任务标为阻塞，且能排超期任务。ExamGraph 仍以有效硬先修、净预算、可行闭包与暂缓解释计算最终任务；现有 `UserEdits` 组合语义见 D4。[图谱改动](https://github.com/SunnyBoy-y/LearnGraph/blob/99f8c66686652153497abbc11d9aac60ba56b3f9/backend/app/services/graph_changes.py#L811-L889) · [排期代码](https://github.com/SunnyBoy-y/LearnGraph/blob/99f8c66686652153497abbc11d9aac60ba56b3f9/backend/app/services/workflow.py#L1852-L2017) |
| **HKUDS/DeepTutor** · `2f3eada` · Apache-2.0 | 中文 prompt 将章节覆盖、引用和概念图结合，再用代码去环、排序和补覆盖。 | 按指定范围仅作 AGENT-03/05/08 的架构与提示词思路参考。按 ExamGraph 自己的 `docId/page/blocks` 验证依据，保留 §5.6 的剪环与降置信度；不移入后端、PDF 工具链、素材或权重。[中文提示](https://github.com/HKUDS/DeepTutor/blob/2f3eada2f7e756d8ff1efa0045722357b6ecd3a6/deeptutor/book/prompts/zh/spine_synthesizer.yaml) · [生成代码](https://github.com/HKUDS/DeepTutor/blob/2f3eada2f7e756d8ff1efa0045722357b6ecd3a6/deeptutor/book/agents/spine_synthesizer.py#L119-L176) · [许可](https://github.com/HKUDS/DeepTutor/blob/2f3eada2f7e756d8ff1efa0045722357b6ecd3a6/LICENSE) |
| **lfnovo/open-notebook** · `ef2ef53` · MIT | 模型工厂按任务选择 provider；播客任务分开保存大纲、逐字稿和音频，合成失败仍可取回文本。 | 按指定范围仅作 AGENT-02、MEDIA-02/03 的模型适配与分阶段失败处理参考。继续使用 pg-boss、现有私有对象存储、`Lecture` 的单讲义口播和句级时间轴。[模型工厂](https://github.com/lfnovo/open-notebook/blob/ef2ef536f0a22af363c03429333af699f0e643ca/open_notebook/ai/models.py#L201-L284) · [播客任务](https://github.com/lfnovo/open-notebook/blob/ef2ef536f0a22af363c03429333af699f0e643ca/commands/podcast_commands.py#L193-L459) |

## 许可与发布

采用发布包时核对实际安装版本、传递依赖及其许可。移植具体源码或提示词时固定源文件与提交，保留适用的版权、许可证、NOTICE 和改动说明。只借鉴公开行为的项目在记录中标为“参考”。OCR 的代码、模型权重和商业服务分别核对；课件本身的再分发权仍按 §8.1 判断。

## 实施顺序

| 批次建议 | 前置与交付 | 决策证据 |
|---|---|---|
| 先评审 PARSE-03 → PARSE-04（2 项） | 已交付 PARSE-02 与 TRACK-01。首项输出形状、表格单元格和可回查的坐标；第二项产出保留页块引用的备注输入，同步已裁决的 Zod 与导出。 | 原始 `mixed-shapes` 的缺省坐标和隐藏页须有回归；逐块真值、备注召回以及 Zod 与 JSON Schema 的一致性按原 AC 独立验收。 |
| 到证据抽屉批次接 PDF 渲染 | WEB-15 消费 PARSE-08 渲染件与 PARSE-07 的比例校验，扫描页与纯文本降级各自检查。 | 同一页重复文本、多个证据块、缩放/旋转、转换失败；已有 40 处人工定位与 ≥90% 指标继续有效。 |
| 到听讲批次接合成与播放 | MEDIA-01/02 → MEDIA-03 → WEB-12。在服务端统一时间单位、合成顺序与缓存，在浏览器消费 `AudioAsset.segments`。 | 对两个 provider 分别录得真实词边界与音频。用跨片句、标点停顿、倍速及跳句检验 <300 ms 对齐；未命中 <3 s、命中 <300 ms 的起播另测。 |
| 生成和流式交付沿用原批次 | AGENT-01/02 到 AGENT-08/09，API-01/WEB-03 按实际阶段接入。可读讲义、通过盲验的题目和已校验的图表分别发布。 | 模型分片不占可重放序号；SSE 隔离、断线补发、证据回查与 C1–C4 分别取证。自建 OCR 服务的部署与模型许可另行裁决。 |

### 先接哪一端

原页从一个带页尺寸、旋转和稳定块 ID 的 `DocPage` 正向渲染。缺渲染件时用原文列表，比例失配时给整页与块列表，扫描页整页定位，备注只定位到所属页及备注文本。TTS 从同一份 `Lecture` 生成口播稿，在 worker 将 provider 的计量单位换成毫秒，聚合成 `AudioAsset.segments`。各资产在 `apps/api` 鉴权，Vue 使用本项目的页块和句 ID 恢复位置。共享音频授权引用/删除仍待 D6，缓存命中不能跳过课程归属校验。[证据与进度待决项](handoff.md#仍需负责人裁决) · [音频契约](../packages/schema/src/audio.ts)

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

### 接入责任

- **PARSE-03、PARSE-07** 复用组内比例、偏移和表格网格的计算思路，按 PARSE-02 的 `SlideRef.path` 处理可见页。在完整变换上按上游坐标语义先还原页内位置，再按同单位页宽/高归一化。子坐标缺失时仍保留可确定的内容，局部无法定位走既有 partial 路径；禁止猜框或使一页失败丢掉整课。分别用原夹具和平移/缩放、嵌套、翻转/旋转对照核验。抄录或改写具体 MIT 片段时留下原版权、许可和对应 revision。[页序实现](../packages/docparse/src/pptx/order.ts) · [上游组变换](https://github.com/pipipi-pikachu/pptxtojson/blob/d8d30e192bbebb550496a0e38db020407598bbfb/src/pptxtojson.js#L640-L731) · [上游表格类型](https://github.com/pipipi-pikachu/pptxtojson/blob/d8d30e192bbebb550496a0e38db020407598bbfb/types/index.d.ts#L177-L211)
- **PARSE-03、PARSE-04、PARSE-06** 从 `cNvPr` 和真实表格行列生成 `spN` / `spN!rRcC`，按 §3.2 重排；上游 `order` 是显示层次，布局/母版元素不自动成为正文证据。原文和备注直接读 `a:t`，保留实体解码后的原文；S3 用稳定块 ID 回查，备注专用 `order=-1`。转换后的坐标和上游 HTML 均不能替代源块身份。[上游备注](https://github.com/pipipi-pikachu/pptxtojson/blob/d8d30e192bbebb550496a0e38db020407598bbfb/src/pptxtojson.js#L382-L460) · [元素身份](https://github.com/pipipi-pikachu/pptxtojson/blob/d8d30e192bbebb550496a0e38db020407598bbfb/src/pptxtojson.js#L584-L597)
- **PARSE-05、PARSE-11** 原公式、图片关系与证据仍归 docparse。上游的 OMML 转 LaTeX 可作对照，保留 v2.0 的线性原文、vision 读法和失败回退。生产选型须通过原有的 200 张真实可见幻灯片、文本块 precision/recall 各 ≥98%、逐课计数偏差 <10% 和备注 100% 的门槛。208 页读通只证明这四个文件能完成一次解析。[上游公式分支](https://github.com/pipipi-pikachu/pptxtojson/blob/d8d30e192bbebb550496a0e38db020407598bbfb/src/pptxtojson.js#L600-L637)
