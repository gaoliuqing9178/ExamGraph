## 开发日报 · AGENT-02 · 2026-12-12

**完成**：交付四档 LLM 路由、主备退避、并发 4、课程 120 万 Token 持久预算、两次结构修复及 PPTX 视觉组合入口。
**独立验收**：[AGENT-02-round2.md](../qa_reports/AGENT-02-round2.md)，round 2，AC1–AC6 全部 PASS。round 1 的同模型同温核验与迟到 usage 漏记已修复，失败报告保留。开发方和验收方分别运行全量门禁，706 条测试通过，32 schema 一致；原生 Node 构建消费与真实模型两次写回通过。
**关键决策**：负责人批准 p-limit 3.1.0、Zod 4.6.7 和必要公开导出。reasoning/verify 默认温度分别为 0.1/0.2，同模型冲突拒绝。供应商调用结束时恰好一次记账，迟到结果仍可持久化，物理调用并发仍限制 4。单课程预算跨 jobs 汇总现有 checkpoint.usage，80% 写持久告警。10 个变异全部被守卫拦截。
**遗留问题**：进程被终止且供应商尚未返回时，未知费用按 D7 留给供应商幂等或账单核对。AGENT-06 仍需证明核验提示不含答案。远端 CI 尚未执行。
**下一步**：先筹备 TRACK-02 的主金标材料与人工标注；AGENT-03 仍依赖 TRACK-02，AGENT-04 依赖 AGENT-03。WEB-01 可另行报审。

## 开发日报 · AGENT-01 · 2026-12-12

**完成**：交付必填降级的 Step、确定顺序编排、原子 checkpoint/事件、pg-boss 四队列与跨进程恢复骨架。
**独立验收**：[AGENT-01-round2.md](../qa_reports/AGENT-01-round2.md)，round 2，AC1–AC4 全部 PASS。round 1 的生产构建遗漏 queue 已修复，原生 Node 实际消费 parse/graph/content/eval 四队列并写 usage、checkpoint、done。真实 kill 恢复与小连接池重复投递均通过。
**关键决策**：采用已批准 D7 原则，只有 S12 结算后进入 done，已提交步骤复用。会话级 advisory lock 串行同 job，短事务原子写事件和 checkpoint。账本复用 worker 会话并在释放后切回连接池，避开小池饥饿。服务端导入模块保持惰性，由宿主组合阶段工厂。
**遗留问题**：完整阶段业务、SSE 恢复、讲义待就绪和音频分片读取由后续对应 feature 交付。远端 CI 尚未执行。
**下一步**：下一批先按依赖报审 TRACK-02 或 WEB-01。AGENT-03/04 待 TRACK-02 解阻后承接本轮骨架。
