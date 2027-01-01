# ExamGraph 开发日报 · 2026-12-25 · AGENT-09

## 一、本轮交付

| feature | 状态 | 独立验收报告 | 核心结论 |
|---|---|---|---|
| `AGENT-09` | ✅ `done` | [round 1](../qa_reports/AGENT-09-round1.md)（FAIL）、[round 2](../qa_reports/AGENT-09-round2.md)（FAIL）、[round 3](../qa_reports/AGENT-09-round3.md)（**PASS**） | AC1–AC5 全 PASS，全量门禁与 32/32 schema 校验退出码 `0` |

## 二、验收关键数据

- **AC1（一次通过率 ≥ 70%）**：主金标 `tcpip-routing-2026` 50 节点真实 `qwen3.8-flash` 实跑 **`45/50 = 90.0%`**，另 5 节点经一次定向重写全部通过（`verified = 50/50`）。
- **AC2（降级率 ≤ 15%）**：**`0/50 = 0.0%`**。
- **AC3（哈希复用与 L2 变体配额）**：真实 Fastify + Postgres `agent09.integration.test.ts` **`4/4` 通过**：并发 4 次普通请求原子去重仅建 1 job / 1 次生成 / 1 行记录；重复同内容哈希返回 `reused: true`（零新 job/零 LLM）；L2 `{ variant: true }` 递增 `seq=1/2` 且第 4 张返回 `422`（总数 `3`）；禁用 L2 返回 `422`；讲义更新后重新生成 `seq=0`；月配额耗尽返回 `422 TOKEN_BUDGET_EXCEEDED`。
- **AC4（独立 SVG 浏览器打开无丢字/无遮挡）**：Playwright Chromium 独立扫描 50 份真实金标 SVG + `_degraded_sample.svg` + 合成 D9 菱形自环/`total=0` 图（共 52 份）：XML 错误 `0`、文字缺失 `0`、`viewBox` 裁切 `0`、节点间重叠 `0`、边标签撞节点/互撞/溢出/撞页眉页脚 `0`、201 点曲线穿非端点节点框 `0`；`diagrams.json` 重渲染与磁盘 `.svg`、`gold-report.json` `svgBytes` 均 `0` 差异。
- **AC5（I9 违例数 = 0）**：50/50 节点全部通过 Zod、`validateDiagramSpec` C1–C4、真实 PPTX 块存在性核验、布局有限正尺寸与 SVG 输出，I9 违例 `0`。
- **门禁与变异**：`EXAMGRAPH_PG_TEST=1 ... pnpm verify` 退出 `0`、`pnpm schema:check` `32/32` 一致、ADR-3 `88` 文件 `0` 违规、密钥扫描 `0` 命中、守卫变异 **`15/15` 击杀（`0` 存活）**。

## 三、关键工程决策与迭代过程

1. **D9 落地且零改 `packages/schema`**：严格复用现有 `DiagramSpec` 表达降级态（`kind='compare'`、`步骤`/`原文依据` 两列、`edges=[]`、`status='degraded'`、`step-01`/`ev-01` 稳定 ID、真实 `evidence`）；`total=0` 标注「锚定不适用」而非 `0/0`。
2. **领域无关短标签候选提取（不放宽 `validate.ts`）**：首轮/二轮真实 `qwen3.8-flash` 基线均为一次通过 44%、降级 28%（主因英文长短语 >18 字符与非思考模型改写/幻觉状态名）。在 `s11-diagram.ts` 新增纯代码 `extractAnchorCandidates()` 从节点自身讲义和术语表确定性提取 `2–18` 字符原词候选后，一次通过率跃升至 **`90%`**、降级率降至 **`0%`**。
3. **仅复用锁文件已有 `elkjs@0.12.2`**：零新包下载，已登记 `docs/upstream-reuse.md`。
4. **独立 QA 三轮闭环**：
   - round 1 检出 `n-dns.svg` 跨层边标签「成功」遮挡 `DNS` 与互撞 → 新增前向跨层下方绕行、边标签置顶与碰撞避让、菱形留白与英文词边界折行；
   - round 2 检出 `n-rip.svg` 同列更宽菱形误触发绕行导致虚线穿 `n3` 左上角 → 新增 `sameCol` 排除同列兄弟、`maxBottomInHorizontalSpan` 全局避让、`n-rip` 确定性坐标 200 点曲线回归测试并重导同步 `gold-report.json`；
   - round 3 全项 `PASS`。

## 四、非阻断遗留与后续观察

1. **合成极端拓扑启发式路由边界（金标 `0/50` 命中）**：`real_elk_c5` 目标正下方节点穿线、7 平行边上移侵入 `caption`、`sameCol` 中心对齐与 `elkjs` 左对齐差异、超高硬编码节点曲线峰值边界——后续独立优化可评估改用 `elkjs` 原生 `edge.sections`。
2. **规格口径记录**：`§5.10`「预取 2 个」留待 `WEB-13` 客户端触发；`enqueueDiagramBatch` 遇 `lecture === null` 仅推 `asset_failed(degraded=false)` 未落 `degraded` 行；主金标无 `sequence` 节点（D9-2 仅单测验证）；均值 `4,381 token/图`（高于 §5.10 估 `2,500`）且 `api.monthly_usage` 写回待 S12 结算接入；`n-link-state.svg` 含 2 条通过 C4 的非 7 类例外词边标签。

## 五、下一步

以 `pnpm workflow:context` 实时重算候选（非批准）：优先推荐 `WEB-13`（图表画布，消费 `AGENT-09` 已验收的 `DiagramSpec.layout`、SVG 与降级/锚定诚实标注）与 `GATE-01`（D11 裁决已落地）。
