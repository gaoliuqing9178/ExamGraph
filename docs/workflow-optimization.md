# ExamGraph · 按阶段取上下文

工作流只读原始清单、规格和索引，不另维护一份进度表。项目规则以 [AGENTS.md](../AGENTS.md) 为准。以下命令从仓库根运行；示例 ID 不代表批准。

## 1. 提案 → 实现

```powershell
git status -sb
pnpm workflow:context
pnpm workflow:context --features 'AGENT-01,AGENT-02'
# 确定范围后，仅读这批引用的规格正文
pnpm workflow:context --features 'AGENT-01,AGENT-02' --spec
```

- 无参按 `features[].status` 实算进度，不依赖手写计数。候选只包含 `todo` 且直接依赖全部 `done` 的条目，按 T 日数字排序；进行中、阻塞、送验另列。人工标注、授权、服务和待决事项不会自动就绪。核对 [handoff §一](handoff.md#一当前状态) 近期限制再提案，等负责人确认后实施。
- 指定 ID 保留清单的任务、工时、风险、降级、例外、逐条 AC（criterion/check/evidence）和产物。`D7:L…` 指向 [handoff §十一](handoff.md#仍需负责人裁决) 的待核行，不是裁决；`ID:L…` 指向 [QA 索引](../qa_reports/INDEX.md) 的相关轮次。按需查对应行，不从文件名推断 PASS。检查当前接口、依赖契约及手册 §三/五/十一，涉及复用要另读 [选型记录](upstream-reuse.md)。
- `--spec` 只打印 [examgraph.md](../examgraph.md) 引用小节，按首次出现去重；缺失或重名报错，回原文核对。已读过的公共小节不必反复加载。默认输出到终端；任一模式加 `--save` 仅打印新建的 `.tmp/workflow/context-*/context.md` 路径。快照只供当次使用，换基线后重算。PowerShell 读文件用 `Get-Content -Encoding utf8 -LiteralPath <路径>`。

## 2. 开发内循环

```powershell
pnpm verify:scope --features 'AGENT-01,AGENT-02' --dry-run
pnpm verify:scope --features 'AGENT-01,AGENT-02'
```

`--dry-run` 只列计划。按 `owner` 和 `artifacts` 合并工作区，再补专项检查；每条命令跑一次，首次失败就停止并返回非零。基准和解析矩阵使用 `--no-write`。这是清单映射，不是 Git 依赖分析，也不执行 AC 里的自由文本。按实际 diff 补测受影响调用方、根脚本和集成路径。已有占位测试或缺少人工材料时，局部全绿不说明功能已完成。新检出若 Web 报找不到 `@examgraph/schema`，先核对安装及 `pnpm --filter @examgraph/schema build` 产物。

## 3. 送验与续接

开发方、全新上下文验收方在同一候选基线**分别执行** `pnpm verify`。各自保存日志，避免把成功输出反复送回对话。PowerShell 示例（改 Zod 仍按 AGENTS §4 额外验证）：

```powershell
New-Item -ItemType Directory -Force .tmp/workflow | Out-Null
$log = ".tmp/workflow/verify-$([guid]::NewGuid()).log"
pnpm verify *> $log
$rc = $LASTEXITCODE
"exit=$rc log=$log"
if ($rc -ne 0) { Get-Content -Encoding utf8 -LiteralPath $log -Tail 30; exit $rc }
```

[QA 模板](../qa_template.md) 的派工单、逐 AC 原始输出与独立人工凭据照旧。同批仅验收方的全量附加检查可归档一次并跨报告引用，`.tmp` 路径不能替代正式证据。修复或解阻后重跑全量，受影响项含依赖方另派新代理，追加轮次。续接只传获批 ID、基线、未完事项及证据位置；不要向验收方传实现方案或预期判定。
