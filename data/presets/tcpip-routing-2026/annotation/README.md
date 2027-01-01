# TRACK-02 标注包（标注者 B）

本目录只包含标注者 B 需要的材料。**在提交 B 的标注前，请不要打开** `graph.json`、`quiz.json`、`.tmp/track02/annotator-a.json` 或任何含 A 标签的文件；否则本轮独立性失效。

## 1. 依赖类型标注

填写 [track02-annotator-b.csv](file:///h:/ExamGraph/data/presets/tcpip-routing-2026/annotation/track02-annotator-b.csv)：

- 共 49 对「目标节点 ← 候选前置」；`label` 只填 `hard`、`soft`、`related` 或 `none`。
- 判据见 [track02-targets.json](file:///h:/ExamGraph/data/presets/tcpip-routing-2026/annotation/track02-targets.json) 的 `labelScheme`。
- 若认为前置选错，在 `comment` 写建议的前置标题；不要改 `targetNodeId`/`prereqNodeId`。
- 不要与其他标注者讨论；不要查看 A 的结果。

## 2. 30 道公开题分摊

填写 [track02-exam-questions-b.csv](file:///h:/ExamGraph/data/presets/tcpip-routing-2026/annotation/track02-exam-questions-b.csv)：

- 每题填 1–3 个 `nodeIds`，用 `;` 分隔，例如 `n-arp;n-next-hop`。
- 节点 ID 从 [track02-node-index.csv](file:///h:/ExamGraph/data/presets/tcpip-routing-2026/annotation/track02-node-index.csv) 选。
- `confidence` 填 0–1；`comment` 可写判断理由或不确定点。

## 3. 计算 κ 与仲裁

B 完成后由开发方运行：

```bash
pnpm track02:kappa
```

脚本读取 `track02-annotator-b.csv` 与 `.tmp/track02/annotator-a.json`，输出逐对一致性与 Cohen's κ，并生成待仲裁清单。κ ≥ 0.70 后逐条仲裁，仲裁记录写入 `track02-round1-result.md`。

## 4. 独立性与留档

- A 的依赖标签在 B 完成前只存在于 `.tmp/track02/annotator-a.json`，不进入本目录。
- B 的原始 CSV 与仲裁记录一并留档；不得用 A 的结果覆盖 B 的原始文件。
- 题目分摊的 A 结果在 `.tmp/track02/draft/graph.json` 的 `exams` 中；B 完成前不用于对比。

## 5. 公开模拟题与映射评测样本（2026-12-14 追加）

- 依据负责人 2026-12-14 裁决与 TRACK-02 round 2 复验报告，在原有 30 道基础上追加 20 道团队自编模拟题（`exam-31`…`exam-50`），公开模拟题与映射评测样本合计 **50 道不同题**。
- 50 道题均为团队自编模拟题，依据本课 CC0 1.0 内容编写，不是来源课件或闭卷真题；`examId` 统一为 `mock-2026`，来源与许可声明见 [license.md](../license.md)。
- 逐题 gold 考点分摊与来源页清单：[track02-mapping-eval.json](track02-mapping-eval.json)；`track02-exam-questions-b.csv` 已同步追加 20 道题的节点分摊记录。
- 新增 20 道的裁决与来源页记录：`data/fixtures/annotation/track02-exam-round3-additions.json`。
