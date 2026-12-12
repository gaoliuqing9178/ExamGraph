## 开发日报 · CI-FIX-01 · 2026-12-12

**完成**：修复三个 CI job 的 Node/pnpm 不兼容及 Actions Node20 弃用告警，添加三条回归守卫。
**独立验收**：[CI-FIX-01-round1.md](../qa_reports/CI-FIX-01-round1.md)，round1，AC1–AC4 全 PASS。开发方与独立验收方全量709条测试通过，schema检查、27组性能基准、478页解析门禁退出0。
**关键决策**：CI使用本机已验证 Node22.20.0，项目 Node下限沿用当前值。先安装Node再安装pnpm11.1.3，pnpm/action-setup负责缓存。官方checkout7.0.1、setup-node7.2.0、pnpm/action-setup6.1.1均为Node24运行时，API核验版本与inputs。旧Node22.12变异被测试拦截，恢复后3条通过。
**遗留问题**：远端运行结果在推送后继续追踪。
**下一步**：推送本次修复并监测三个CI job完成。

## 开发日报 · CI-FIX-01 · 2026-12-12（round2）

**完成**：继续修复远端暴露的 Web 测试工作区包解析失败，补齐共享源码 alias 并添加回归守卫。
**独立验收**：[CI-FIX-01-round2.md](../qa_reports/CI-FIX-01-round2.md)，round2，AC1运行时与安装顺序、AC2无dist测试、AC3正反变异、AC4原门禁和专项均PASS。开发方与全新上下文验收方各自完整运行pnpm verify，710条通过。验收方另隔离全部9个dist运行pnpm test通过，32份schema一致、27组性能通过、478页解析0失败。
**关键决策**：Web Vitest复用仓库既有workspaceAlias，使用.js扩展名兼容本包TypeScript配置。回归测试先红，补配置后绿，移除alias变异再次红。前次推送的lint-and-typecheck和test-parsers已成功，test-and-bench在HomeView导入schema处失败，本轮据原始远端日志修复。
**遗留问题**：无。本地开发方和独立验收方均含Postgres测试710条通过；远端按既有环境开关跳过DB的6条和API的7条集成测试，697条通过、13条跳过。
**下一步**：修复提交44fa967已推送，远端运行[48972349179](https://github.com/gaoliuqing9178/ExamGraph/actions/runs/48972349179)于2026-12-12完成，lint-and-typecheck、test-and-bench、test-parsers均success。后续每次修改沿用完整门禁和独立验收。
