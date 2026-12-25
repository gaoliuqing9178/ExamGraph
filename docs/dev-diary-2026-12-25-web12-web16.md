# 开发日报 · 2026-12-25（WEB-12 / WEB-16）

## 一、本轮交付与独立验收结论

| Feature | 轮次 | 独立判定 | 报告路径 |
|---|---|---|---|
| `WEB-12`（听讲模式 + `stores/learn.ts` 节点级 404 缓存修复） | round 1 → round 2 | round 1 `FAIL` → round 2 **`PASS`** | [WEB-12-round1.md](../qa_reports/WEB-12-round1.md) · [WEB-12-round2.md](../qa_reports/WEB-12-round2.md) |
| `WEB-16`（设置页 + `docs/privacy.md` D6 补齐） | round 1 | **`PASS`** | [WEB-16-round1.md](../qa_reports/WEB-16-round1.md) |

共同候选基线：`HEAD 8a8692a737775294ba7c58f8c8bc271831d32576` + 26 项变更（round 2 开发方 `BUNDLE_SHA256=5604c1e6fb15a26439a0334942260943356cc95f1641a71d34251d017581e506`，验收方 `path:sha256` 指纹 `90dbb1a5ba09dc175c05f132f3a1ba6aa431edd099499c3031012b5a615b4f1e`）。

## 二、关键改动与决策

1. **依赖批准与登记**：引入 `apps/web` devDependency `@axe-core/playwright@4.14.1`（`MPL-2.0`，`engines.node >= 22.12.0`，传递依赖 `axe-core@4.14.1`），仅用于 E2E 无障碍扫描，零生产包泄漏；已登记 [upstream-reuse.md](upstream-reuse.md)。
2. **`WEB-12`（听讲模式 + `WEB-07` 遗留提醒闭环）**：
   - 新增 [listen.ts](../apps/web/src/lib/listen.ts) 与 [ListenView.vue](../apps/web/src/components/learn/ListenView.vue)：单一 `<audio>` 时间轴（`timeupdate` + `250 ms` 定时采样）、点句跳转与暂停重播、暂停拖动即时高亮、`1.0× / 1.25× / 1.5×` 前端 `playbackRate` + `preservesPitch=true`（零新网络请求）、全键盘操作（空格/方向键/1-2-3）、`aria-live="polite"` 播报与下方对应讲义原文；D7 首片 `/chunks/0` 播放与就绪后无缝切换完整 `/stream`（Bearer 拉取 Blob ObjectURL）；`none`/`failed` 显示配额字数与 `422 TTS_BUDGET_EXCEEDED` 恢复时间。
   - 细化 [learn.ts](../apps/web/src/stores/learn.ts)：`/audio`·`/diagrams` 404 缓存由课程级改为按 `courseId+nodeId` 隔离，并支持按需生成时清除。
   - **round 1 `FAIL` → round 2 修复**：① 移除 `seekToMs()` 中误触发的 `checkHeardProgress()`，改为基于 `el.played` 真实已播放区间合并（`sumMergedPlayedMs`），对抗实测暂停拖至 95% 与跳末尾短播 `1492 ms` 均不报 `audio_end`，实际播至 `90.44%` 报 `1` 次且 `p=0.4` 不变；② `tryPlayElement()` 忽略 `AbortError`，`handleAudioPlaying()` 清零 `mediaError`；③ 顺带移除讲义标题泄漏的 `（§8.3）` 并补播放期字幕 `scrollIntoView`。
3. **`WEB-16`（设置页 + D6 `docs/privacy.md` 补齐）**：
   - 新增 [Settings.vue](../apps/web/src/views/Settings.vue)（[SettingsView.vue](../apps/web/src/views/SettingsView.vue) 薄封装保持路由兼容）：AI 讲解开关、仅展示已验火山音色（`zh-female-warm` 默认、`zh-female-calm` 备选，Azure 标注延后）与诚实试听（优先播放本课就绪音频，无则提示并引导去听讲页）、导出 ZIP、二次确认删除回 `/`（[HomeView.vue](../apps/web/src/views/HomeView.vue) 顶部保留可关闭的「验证删除」横幅）、站内隐私与供应商说明面板。
   - 新增 [privacy.md](privacy.md)：补齐 DashScope / 火山方舟 / Azure（延后）清单、RLS/最小化外发/日志脱敏及 D6 `allowDeletedUser` 注销核验有效期与墓碑保留说明。

## 三、验证汇总

- **开发方变异测试**：20/20 拦截（`M1`–`M16` + round 2 新增 `M17`–`M20`；初轮 `M11` 存活已加固 `Learn.test.ts` 后复跑拦截）。
- **全量门禁**：`EXAMGRAPH_PG_TEST=1 pnpm verify` 退出码 `0`（验收方首跑 `scripts/export-json-schema.test.ts` 遇 Windows `UNKNOWN` 瞬态后重跑全绿）、`pnpm schema:check` `32/32` 一致、`@examgraph/web build` 退出码 `0`（`dist` 零 `axe` 泄漏）、Playwright `test:e2e` `37 passed`、ADR-3 边界 `88` 文件 `0` 违规、密钥扫描 `0` 命中。
- **进度**：`feature_list.json` 更新为 `done=60/69`（`todo=9`）。

## 四、遗留问题与观察（非阻塞，未改已验代码）

1. **P3（跨浏览器，`ListenView.vue:212-219`）**：`loadedSourceKind.value = target.kind;` 在 `if (loadedSourceKind.value === 'chunk' && target.kind === 'stream')` 之前执行，导致 `carriedPlayedIntervals` 恒为空；Chromium 换 `blob:` 后仍保留 `played`，后续建议先存 `prevKind` 并补 `chunk → stream` 重置单测。
2. **环境库漂移（独立于本批代码）**：本地 Docker 共享库 `examgraph` 的 `api.course_deletions` 缺少 `candidate_audio_keys` 列（系 `0003_media03_api04.sql` 在 round 3 就地追加列所致；新建临时库从头 `pnpm db:migrate` 完全正常）。
3. **口径观察（`examgraph.md §1.3`）**：冷缓存 `< 3 s` 在线火山方舟首片 TTFB 尚未实连验证（历史 2 片总耗时 `21,615 ms`），本地注入 `250 ms` 首片下 D7 前端起播总耗时 `429 ms`。
4. **`WEB-16` P3 UI 观察**：AI 讲解关闭后左栏 `LearnOutline` 仍展示讲义标题；试听未自动截断前段；`open-privacy-panel` 按钮被 flex 列拉伸为全宽；删除 Toast 短期遮挡顶部导航；`docs/privacy.md` 为 `<code>` 文本。

## 五、下一步

依赖已满足待评审候选（以 `pnpm workflow:context` 重算为准，非批准）：
- **`AGENT-09`**（T10，P0/L1，10h，解锁 `WEB-13` → `QA-01` → `QA-02` → `TRACK-03` → `GATE-03` → `OPS-01/02`）— 须先裁决 `D9`。
- **`GATE-01`**（T7，P0/L0，4h）— 须先裁决 `D11` 并明确是否含 S1–S7/S10 生产管线接线。
