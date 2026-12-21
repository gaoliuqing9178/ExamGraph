# 开发日报 · MEDIA-02 · 2026-12-21

## 完成

- 交付 `packages/media/src/script.ts` 并从 `packages/media/src/index.ts` 导出：纯规则、确定性、无 IO 的口播稿生成。按「引导语 → 总结 → outline → workedExample.steps → pitfalls → memoryHook」分段，段间输出 400ms `<break>`，不插入序号词；清除 Markdown 结构并保留数学符号与正文；优先使用 `LectureSection.speech` 与源页非备注公式块的 `DocBlock.speech`，缺失时将纯文本/LaTeX 公式按语境转口语（ASCII 箭头/不等于、标识符连字符与下划线词分隔、CIDR/端口/前缀斜杠、截断 MAC 前缀、范围连字符、转义下划线、十六进制前缀与标点保留）；不拼入原页备注；提供 `charCount` 与字符预算估算。新增 `packages/media/src/script.test.ts`，无 schema/API/依赖变更。

## 独立验收

- 报告：[qa_reports/MEDIA-02-round1.md](../qa_reports/MEDIA-02-round1.md)（**FAIL**，AC2）、[qa_reports/MEDIA-02-round2.md](../qa_reports/MEDIA-02-round2.md)（**FAIL**，AC2）、[qa_reports/MEDIA-02-round3.md](../qa_reports/MEDIA-02-round3.md)（**PASS**，AC1–AC5 全 PASS）。
- **round 1**：AC1/AC3/AC4/AC5 与附加检查 PASS；AC2 FAIL——真实金标缺少 speech 的例题公式 8 类误读（`->`/`<-`/`!=`、`Wi-Fi`/`access-list` 连字符、`/25`、`TCP/443`、`\text{min\_bandwidth}` 等）。
- **round 2**：round 1 的 8 条已修复；AC2 仍 FAIL——`dst_MAC`/`IP_dst`/`RESV_merged` 被当作单字符下标拆分、`Prefix = 01-00-5E-0...` 连字符被读成减号；另观察范围连字符、十六进制 `0x0800` 与逗号丢失。
- **round 3**：AC1–AC5 全 PASS。20 份实际金标讲义 + 20 份 Markdown 注入变体违例 0；带 speech 公式 18/18；102 条例题公式反斜杠命令 0；10/10 已知 LaTeX 对照与 16/16 期望口语逐项一致，round 1/2 的 12 条误读（含范围/十六进制/逗号观察项）全部修复；10 份预算误差 max 1.0886% < 10%；两次生成 SHA-256 相同、`firstDiffAt=-1`；备注隔离与 `DocBlock.speech` 生效。
- **附加检查**：共同基线 `EXAMGRAPH_TEST_DATABASE_URL=... EXAMGRAPH_PG_TEST=1 pnpm verify` 退出 0（media 44 测试、web 117、api 99、根 115；边界 88 文件 0 违规、strict 正反例通过），`pnpm schema:check` 32/32 一致，公开契约/密钥/边界全 PASS；开发方守卫变异媒体侧共 11 个（初轮 4、round 2 修复 3、round 3 修复 4）全部被拦截。

## 关键决策

- **口播稿顺序与停顿**：`intro` 与 `tldr` 分段输出，`outline` 按段输出（标题 + 纯文本正文 + 公式口语），`workedExample.steps` 逐步输出，`pitfalls` 逐条输出，`memoryHook` 可选；段间统一 400ms SSML 停顿，口播稿独立于音频，不依赖 TTS 合成。
- **公式口语规则**：`LectureSection.speech` 优先，其次在证据页的非备注块中按 `latex/text` 精确匹配取 `DocBlock.speech`，否则走 `latexToSpeech` 的 LaTeX 与语境规则；不读取备注块正文或备注 speech。
- **真实讲义兼容**：真实 S8 例题公式含大量非 LaTeX 标识符与 ASCII 写法，逐轮把 `->`/`<-`/`!=`、标识符连字符/下划线、截断 MAC、范围连字符、`0x` 十六进制前缀与标点纳入确定性规则，并固化真实公式回归用例，避免依赖模型补充 speech。
- **字符预算**：`charCount` 与 `estimateTtsBudget.chars` 均统计口播正文分段码点数（不含 SSML 与换行），为 MEDIA-03 提供稳定估算口径。

## 遗留问题

- 真实主金标 `n-dns` 讲义正文含 Windows 路径反斜杠（非 LaTeX 命令），口播稿保留原路径字符；未阻断 AC2（仅要求无 LaTeX 命令残留），后续若需朗读优化可单独处理。
- 非阻断观察：ACL 行 `! Implicit: ...` 的 `!` 与 `RESV 下标 1 )` 右括号前空格保留，不改变语义。
- 仅验证真实金标 50 份讲义中的例题公式；新增公式形态时应继续补充 `script.test.ts` 回归。

## 下一步

本轮 `MEDIA-02`、`WEB-14`、`WEB-10` 已归档，进度 49/69。`pnpm workflow:context` 后续候选为 `GATE-01`、`API-02`、`WEB-11`、`MEDIA-03`、`AGENT-09`、`API-04`，其中 `MEDIA-03` 可直接消费本模块 `buildNarrationScript`；待负责人确认下一轮范围。
