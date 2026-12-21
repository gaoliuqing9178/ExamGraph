# 开发日报 · WEB-10 · 2026-12-21

## 完成

- 交付 `apps/web/src/views/Graph.vue`（路由 `/c/:id/graph`，替换并删除占位 `GraphView.vue`）与纯函数 `apps/web/src/components/graph/Aggregate.ts`：Vue Flow + elkjs（layered/RIGHT，异步动态加载，首屏先渲染同步兜底分层布局）；章级聚合 `W_C=Σw_v`、`P_C=Σw_v·p_v/W_C` 与跨章硬依赖计数及章间边标签；点击节点高亮 hard∪soft 上游传递先修链与下游直接解锁，related 不参与，其余节点与边退暗；节点以面积/边框映射权重、底色分档映射掌握度、徽章显示学习顺序；章级/节级切换、章节点下钻与清除聚焦保持选中态；支持 `data-*` 属性与面板展示便于验收。
- 按负责人批准引入 `@vue-flow/core@1.48.2` 与 `elkjs@0.12.2`，同步 `pnpm-lock.yaml`、`pnpm-workspace.yaml`（`allowBuilds.vue-demi=true`）与 `docs/upstream-reuse.md` 依赖记录；新增 `Graph.test.ts`、`Aggregate.test.ts` 与 `e2e/web10.spec.ts`（80 节点、6 节点高亮与金标 50 节点回归）。

## 独立验收

- 报告：[qa_reports/WEB-10-round1.md](../qa_reports/WEB-10-round1.md)（**FAIL**，AC2）、[qa_reports/WEB-10-round2.md](../qa_reports/WEB-10-round2.md)（**PASS**，AC1–AC3 全 PASS）。
- **round 1**：AC1 PASS（80 节点 3 次加载墙钟 442/408/438 ms、`data-render-ms` 24/23/27 ms、FCP ≤316 ms）；AC3 PASS（6 节点下钻/切换保持选中态）；AC2 FAIL——纯函数 `computeHighlight` 对金标 3 节点与独立 BFS 3/3 一致，但金标 50 节点页面在异步 ELK 布局落地后未重算视口，仅 32/50 节点可见，`n-router`/`n-arp` 越出画布底边 695 不可点击。
- **修复**：异步 ELK 坐标落地后，在 token 仍有效且用户未手动平移/缩放（`move-start` 守卫）时执行 `fitView({ padding: 0.1, duration: 0 })`；`min-zoom` 降为 0.02 允许大图完整 fit；补金标 50 节点 e2e（route 金标 graph.json，断言 ELK 布局后 50/50 节点均在画布内、可真实点击 3 节点且高亮集合与独立 BFS 相等）。
- **round 2**：AC1–AC3 全 PASS。80 节点 3 次加载墙钟 491/436/444 ms、`data-render-ms` 26/25/25 ms、80/80 可见、console error 0；金标 50 节点 50/50 可见并真实点击 `n-router`/`n-distance-vector`/`n-arp` 高亮集合 3/3 相等；章级/节级切换、下钻与清除聚焦往返后选中态与高亮不丢失。
- **附加检查**：共同基线 `EXAMGRAPH_TEST_DATABASE_URL=... EXAMGRAPH_PG_TEST=1 pnpm verify` 退出 0（web 117 测试、api 99、agent 129、根 115；边界 88 文件 0 违规、strict 正反例通过），`pnpm schema:check` 32/32 一致，Playwright e2e 22 passed；依赖安装/许可与批准记录一致；开发方守卫变异 WEB-10 侧共 6 个（初轮 5、round 2 修复 1）全部被拦截。

## 关键决策

- **首屏与布局**：首屏用同步兜底分层坐标立即渲染（记录 `data-render-ms`），动态加载 elkjs 在后台计算坐标；ELK 落地后重算视口但尊重用户已手动平移/缩放，不强制覆盖。
- **高亮语义**：仅 hard∪soft 视为先修依赖，`related` 仅展示不参与；上游取传递闭包，下游只取直接出边；选中节点始终包含在集合中，无选中时全部正常显示。
- **章级聚合**：章权重为节点权重和，章掌握度为权重加权平均；无测量掌握度默认 0.15（与引擎 `pFloor` 对齐），`W_C=0` 时 `P_C=0`；跨章边仅统计 hard 且按章对聚合并标条数。
- **下钻与选中保持**：章级点击选中章节并显示聚合详情，可下钻到该章节点；`selectedNodeId` 独立于层级与过滤条件保存，切换层级/下钻/清除聚焦后恢复原选中与高亮；视图切换通过 `data-selected-node` 暴露持久选中态。
- **依赖合规**：`@vue-flow/core@1.48.2`（MIT）与 `elkjs@0.12.2`（EPL-2.0 OR GPL-3.0-or-later）按批准固定版本，未复制上游源码，记录见 `docs/upstream-reuse.md`。

## 遗留问题

- `@vue-flow/core@1.48.2` 发布包已标记 deprecated（上游迁移至 `@xyflow/vue`），当前按规格与批准版本固定，后续升级需单列核对 API、传递依赖与许可。
- ELK 布局对超大图（如 80 节点长链）会整体缩小至较小比例，用户需手动缩放查看细节；后续可考虑按章聚焦或分层折叠。
- 边编辑（确认/硬软/反向/删除与新增边拒环）属 WEB-11，不在本项范围；画布目前为只读展示与选中高亮。

## 下一步

本轮 `MEDIA-02`、`WEB-14`、`WEB-10` 已归档，进度 49/69。`pnpm workflow:context` 后续候选为 `GATE-01`、`API-02`、`WEB-11`、`MEDIA-03`、`AGENT-09`、`API-04`；`WEB-11` 已可直接复用本画布与 `previewUserEdits`，待负责人确认范围。
