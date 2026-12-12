## 开发日报 · CI-FIX-01 · 2026-12-12

**完成**：修复三个 CI job 的 Node/pnpm 不兼容及 Actions Node20 弃用告警，添加三条回归守卫。
**独立验收**：[CI-FIX-01-round1.md](../qa_reports/CI-FIX-01-round1.md)，round1，AC1–AC4 全 PASS。开发方与独立验收方全量709条测试通过，schema检查、27组性能基准、478页解析门禁退出0。
**关键决策**：CI使用本机已验证 Node22.20.0，项目 Node下限沿用当前值。先安装Node再安装pnpm11.1.3，pnpm/action-setup负责缓存。官方checkout7.0.1、setup-node7.2.0、pnpm/action-setup6.1.1均为Node24运行时，API核验版本与inputs。旧Node22.12变异被测试拦截，恢复后3条通过。
**遗留问题**：远端运行结果在推送后继续追踪。
**下一步**：推送本次修复并监测三个CI job完成。
