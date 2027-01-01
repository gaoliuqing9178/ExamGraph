# 验收报告 · WORKFLOW-01

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | WORKFLOW-01（维护验收标识，非产品清单条目） |
| feature_title | 工作流优化：按阶段取上下文与局部预检，保留产品和全量门禁 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-12 / 流程维护，不占 T 日** |
| 报告生成时间 | 2026-12-12 17:59（Asia/Singapore） |
| 代码基线 | dev HEAD `d8486ff7ed74cb77cff9bcf0898be29b7a18fa01` + 派工单十文件；`.tmp/workflow/candidate.sha256` 的 SHA256 为 `8E8A68129E2043CE672078C9774862C4D19DEC1813EAE9622F8192BD45881B3D`，原文见 §四 |
| 验收方 | workflow_qa，独立于开发方 root；派工时间 2026-12-12 17:46 |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | §六 AC1：启动词和根规则合计 10,961 个 UTF-16 单元，新启动词、规则加概览为 5,362；清单独立复算 26/69 已完成、6 个候选，顺序一致。 |
| AC2 | PASS | §六 AC2：五项共 27 个任务、23 条完整 AC 和 10 项产物无缺失；15 次规格引用合并成 11 个小节，正文比对一致；三组误用退出 1。 |
| AC3 | PASS | §六 AC3：四工作区各实际执行一次，基准全跑；第二条命令失败原样返回 23，第三条未执行；基准和解析归档未变化。 |
| AC4 | PASS | §六 AC4：十项候选未动产品、清单、既有 QA 和模板；原脚本、门禁与约束保留，新增 15 个测试和 32 个 schema 一致性检查全过。 |

## 三、通过 / 失败原因

- **AC1**：预期缩小接手输入但不改变决策权。`scripts/workflow-context.ts:46–62` 的实际候选与按清单逐项剔除未完成依赖的结果一致；`AGENTS.md:11、18–20`、`docs/kickoff_prompt.md:7` 注明须报审，`docs/handoff.md:48` 仍保留 TRACK-02 的人工与授权前提。仅用一致换行口径测字符量，不把它当模型计费 token，也未把旧流程假设成必读整份清单。
- **AC2**：预期不丢子项、特批注记、风险、降级、待核与原文。`scripts/workflow-context.ts:65–121` 输出与独立切分的规格正文一致，D4/D7/D9 和被选项及依赖的 QA 索引行均匹配。重复大小写 ID 合并；混入未知 ID 不返回部分成功。`scripts/workflow-manifest.ts:43–77` 的失败路径实测为非零。
- **AC3**：预期预览零执行、真实检查去重、失败即停且不改归档。`scripts/verify-scope.ts:20–67、77–98` 实测按工作区及专项组合，命令清单与后续执行记录可区分。`packages/engine/bench/run.ts:22–26` 和 `scripts/test-parsers.ts:805、852–854` 的不落盘参数经前后 SHA256 与 UTC 写入时间核对。解析矩阵另按离线模式执行，未验证 LibreOffice 转换；PDF 字体警告见原文。既有 agent 占位测试成功不代表 AGENT 产品验收通过。
- **AC4**：预期门禁和产品不退化。`package.json` 仅增加两个根脚本；`AGENTS.md:16–78` 与 HEAD 对比保留开发、验收、八条硬约束与停问规则。手册 §七对三项历史补验的更正与索引实际轮次一致。`git diff --check` 的 LF/CRLF 提醒不构成差异检查失败。产品目录、状态源、规格及 QA 历史无变化，独立全量与附加核查见 §七。

## 四、复现步骤

环境为 Windows PowerShell 7、Node v22.20.0、pnpm 11.1.3，使用该基线已装好的依赖和仓库原有测试环境。以下步骤按验收候选态运行，不应用归档后新 HEAD 替换旧基准。所有命令原文都内嵌在本报告，不依赖可丢弃的测试日志。

1. 工作目录 `H:/ExamGraph`。核对下列候选清单；若 `.tmp` 已清空，先将下面的清单代码块内容以 UTF-8 无 BOM、LF、末尾一个换行保存为 `.tmp/workflow/candidate.sha256`。十个文件须为送验版本。

````text
47ed5e079d73664e83cadf3456861a464aff6136734ff82a231fd8e4b63e2ae7  AGENTS.md
b271b0de7a6dc0fc1a417cf9cf7c8bfa6712185ab44f85c9fa38e1cf4bcd4c75  docs/handoff.md
896f848e28d097b91ce57f0e1cdb60b2cd14516a5959ce52679ee1a7b8bb1a12  docs/kickoff_prompt.md
6b45f169d9bdbbe28c3b5c24a89b46573edd588947cd391cf5ffab8a4be87900  docs/workflow-optimization.md
2f0f25be1849368a3a20fca82cf0a1b9b6121071141960af0d0efe7ce4cea35d  package.json
200fd82cd2eab983a0a3329df8d28fc4bbc88aafb3894cc875976841697ab6a1  scripts/verify-scope.test.ts
f218879b14111815be58dc7e0ae220b6ce72b9fbc99cf4e688a5cc2d956a9ee3  scripts/verify-scope.ts
1d8e60b70dfd842ce3809e892e4f1aced7880ac93ba5be2ccb5436ca853cd642  scripts/workflow-context.test.ts
94b4dfa63c5ef29a5b62f2311acc85ff17b9c67b1b5c1ae196cd7b8fbf52721c  scripts/workflow-context.ts
49642c5f157d592141bfa6549ccaad16da1d7054be9cedc12e9eacf5820a98f2  scripts/workflow-manifest.ts
````

**基线核验命令与真实输出**

````powershell
Set-Location H:/ExamGraph
$ErrorActionPreference='Stop'; $h=(Get-FileHash .tmp/workflow/candidate.sha256).Hash; if($h -ne '8E8A68129E2043CE672078C9774862C4D19DEC1813EAE9622F8192BD45881B3D'){throw 'manifest mismatch'}; git rev-parse HEAD; $h; Get-Content -Encoding utf8 .tmp/workflow/candidate.sha256 | ForEach-Object { $sum,$p=$_ -split '  '; if((Get-FileHash -LiteralPath $p).Hash -ne $sum){throw $p}; "MATCH $p" }
````

````text
d8486ff7ed74cb77cff9bcf0898be29b7a18fa01
8E8A68129E2043CE672078C9774862C4D19DEC1813EAE9622F8192BD45881B3D
MATCH AGENTS.md
MATCH docs/handoff.md
MATCH docs/kickoff_prompt.md
MATCH docs/workflow-optimization.md
MATCH package.json
MATCH scripts/verify-scope.test.ts
MATCH scripts/verify-scope.ts
MATCH scripts/workflow-context.test.ts
MATCH scripts/workflow-context.ts
MATCH scripts/workflow-manifest.ts
````

2. 单独开 PowerShell 进程，复制 §七「全量检查」命令；末尾 `exit` 返回此次全量运行的退出码。确认所有阶段均出现，末段 4 个有意制造的 TypeScript 错误必须被探针捕获。
3. 从 §六 AC1 到 AC4 顺序执行每个 `powershell` 代码块。AC3 的第二段仅在该进程内临时配置子命令探针，`finally` 恢复原值；第三段独立执行矩阵的不写盘检查。最后执行 §七「契约、候选与凭据」代码块复核文件。

**复现稳定性**：本基线每组命令各实跑一次；候选、退出码、原文布尔对比、未落盘检查可复算。性能、日志时间与 PID、临时路径因机器而异。计时仅按原基准阈值判断。

**最小复现数据**：仓库 `feature_list.json`、`examgraph.md`、`docs/handoff.md`、`qa_reports/INDEX.md`；条目组合与独立失败输入直接写在下面的命令中。实跑基准和离线矩阵使用原有引擎种子与 `data/fixtures/pptx/manifest.json` 等仓内样本，不依赖新建课程。

## 五、解决方案

本轮无失败项，无需修改产品或放宽断言。回归时按以下步骤处理：

- 若候选或正文对照变为 False，先比较 `feature_list.json` 的实际状态、依赖和 `examgraph.md` 标题，核对 `scripts/workflow-manifest.ts` 与 `scripts/workflow-context.ts` 的选择、行号、去重。只改定位与呈现，不重写历史状态来匹配输出。风险是同前缀标题误配、特批或 D 编号遗漏；复跑 AC1、AC2、AC4。
- 若出现重复执行、探针未返回 23 或归档发生变化，在 `scripts/verify-scope.ts` 按命令参数去重，保留两个报告型命令的 `--no-write`，按首次非零状态停止。以 AC3 三段命令复跑，确认 `EXEC` 没有第三条且两份文件前后指纹一致。不要以更新已归档实测来消除差异。
- 若根脚本或规则漂移，用 AC4 的 HEAD 对照精确定位 `package.json`、`AGENTS.md` 中丢失的原条款或命令，恢复原门禁并检查入口文档。风险是把局部预检当作 QA 或承袭历史授权；复跑 AC1–4、`pnpm verify` 及批次附加检查，若发生修复按新基线另派复验。

## 六、证据附录

### AC1

**检查**：无参及指定 ID 实跑；按清单独立计算进度、候选与顺序。字符比较统一用 LF 连接行、忽略文件末行换行，启动词仅计说明要求复制的部分。

**执行命令**

````powershell
Set-Location H:/ExamGraph
$env:NO_COLOR='1'
$overview=pnpm -s workflow:context; "overview exit=$LASTEXITCODE"; $overview
$detail=pnpm -s workflow:context --features 'AGENT-01,AGENT-02'; "details exit=$LASTEXITCODE"; $detail|Where-Object {$_ -like '## *' -or $_ -like '依赖：*'}
$fs=(Get-Content -LiteralPath feature_list.json -Raw -Encoding utf8|ConvertFrom-Json).features
$fs|Group-Object status|ForEach-Object {"status $($_.Name)=$($_.Count)"}
$done=($fs|Where-Object status -eq 'done').id
$ready=$fs|Where-Object { $_.status -eq 'todo' -and !($_.dependsOn|Where-Object {$_ -notin $done}) }|Sort-Object {[int]$_.day.TrimStart('T')} -Stable
$ids=$overview|ForEach-Object { if($_ -match '^T\d+ (\S+) '){$Matches[1]} }
"calculated=$($done.Count)/$($fs.Count); ready=$($ready.id -join ','); count=$($ready.Count); idsMatch=$(($ids -join ',') -ceq ($ready.id -join ',')); totalsMatch=$($overview[0].Contains("done=$($done.Count)/$($fs.Count) · 候选 $($ready.Count)（"))"
$old=((git show HEAD:docs/kickoff_prompt.md) -join "`n"); $new=(Get-Content -LiteralPath docs/kickoff_prompt.md -Encoding utf8) -join "`n"
$oldMsg=($old -split '(?m)^---$')[1].Trim(); $newMsg=($new -split '```')[1].Substring(4).Trim()
$a=((git show HEAD:AGENTS.md) -join "`n"); $b=(Get-Content -LiteralPath AGENTS.md -Encoding utf8) -join "`n"
$source=(Get-Content -LiteralPath feature_list.json -Encoding utf8) -join "`n"; $o=$overview -join "`n"; $d=$detail -join "`n"
"LF, UTF-16 units: kickoff $($oldMsg.Length) -> $($newMsg.Length); AGENTS $($a.Length) -> $($b.Length); manifest=$($source.Length); overview=$($o.Length); details=$($d.Length)"
"old prompt+AGENTS=$($oldMsg.Length+$a.Length); new prompt+AGENTS+overview=$($newMsg.Length+$b.Length+$o.Length)"
Select-String -LiteralPath AGENTS.md,docs/kickoff_prompt.md,docs/handoff.md,docs/workflow-optimization.md -Encoding utf8 -Pattern '历史授权|等我确认|需人工双人标注|等负责人确认后实施|示例 ID 不代表批准' | ForEach-Object { "$($_.Filename):$($_.LineNumber) $($_.Line)" }
````

**真实输出**

````text
overview exit=0
feature_list.json · done=26/69 · 候选 6（仅依赖已完成，非批准）
T5 TRACK-02 P0/L0 12h ← TRACK-01,SCHEMA-01,PARSE-11 D11:L418 完成主金标课程的 graph.json 与 quiz.json（人工校对），作为全项目评估基准与阈值校准数据。
T6 AGENT-01 P0/L0 8h ← DB-01,INFRA-02 D7:L414 Agent 编排器骨架：Step 接口、幂等键、checkpoint 落库、pg-boss 队列驱动、失败重试与必填降级。
T6 AGENT-02 P0/L0 8h ← SCHEMA-01,PARSE-05,PARSE-10  LLMClient 适配层：四档路由、主备降级、并发限流、Token 预算熔断、Zod 校验与自动修复重试。
T7 WEB-01 P0/L0 7h ← INFRA-01  Vue 3 SPA 骨架：路由表、Pinia store 分层、API 客户端（含 SSE 封装）、登录态与错误边界。
T10 MEDIA-01 P0/L1 8h ← SCHEMA-01  TTSClient 适配层：Azure 神经语音为主（需 WordBoundary），火山引擎为备，统一返回音频 + 词级时间戳。
T10 MEDIA-04 P0/L1 5h ← SCHEMA-01 D9:L416 DiagramSpec 校验器 C1–C4：结构、标签锚定、拓扑、术语一致性。不过则产出可回填的重写依据。
先核 docs/handoff.md §一、§十一（D 编号为待核提示）与相关 QA，再报审；人工凭据、授权和环境另核。
details exit=0
## AGENT-01 · T6 8h · todo · P0/L0 · engineering · packages/agent + apps/api
依赖：DB-01:done, INFRA-02:done；specRefs：§5.1；待核：D7:L414
## AGENT-02 · T6 8h · todo · P0/L0 · engineering · packages/agent
依赖：SCHEMA-01:done, PARSE-05:done, PARSE-10:done；specRefs：§5.9 §5.5 §1.3 §5.1 §7.3 §8.2；待核：另查手册
status done=26
status todo=43
calculated=26/69; ready=TRACK-02,AGENT-01,AGENT-02,WEB-01,MEDIA-01,MEDIA-04; count=6; idsMatch=True; totalsMatch=True
LF, UTF-16 units: kickoff 4356 -> 255; AGENTS 6605 -> 4377; manifest=100096; overview=730; details=2640
old prompt+AGENTS=10961; new prompt+AGENTS+overview=5362
AGENTS.md:11 - **提案**：`pnpm workflow:context` 只列进行中、阻塞、送验项和依赖已完成的候选。核对 [handoff §一](docs/handoff.md#一当前状态) 的近期限制、[§十一](docs/handoff.md#仍需负责人裁决) 及相关 [QA 索引行](qa_reports/INDEX.md)。依赖满足不是批准；历史授权仅限当时批次。
kickoff_prompt.md:7 核对近期限制、相关 QA 与待裁决项，按依赖、工时和可共验性提出数量、ID、顺序、理由和交付物，等我确认。
handoff.md:48   - 评估主线：`TRACK-02`（T5，主金标课程，已由 `PARSE-11` 解阻，需人工双人标注与开放授权 6–8 章同源 PPTX/PDF）
workflow-optimization.md:3 工作流只读原始清单、规格和索引，不另维护一份进度表。项目规则以 [AGENTS.md](../AGENTS.md) 为准。以下命令从仓库根运行；示例 ID 不代表批准。
workflow-optimization.md:15 - 无参按 `features[].status` 实算进度，不依赖手写计数。候选只包含 `todo` 且直接依赖全部 `done` 的条目，按 T 日数字排序；进行中、阻塞、送验另列。人工标注、授权、服务和待决事项不会自动就绪。核对 [handoff §一](handoff.md#一当前状态) 近期限制再提案，等负责人确认后实施。
````

**判定**：PASS。独立候选集合和顺序相同，启动输入缩小，提案与授权仍明确区分。

### AC2

**检查**：混合待办与已交付条目、注记/风险/降级及重复 ID，独立按每个条目对齐任务和连续的 criterion/check/evidence，再以原文比对规格并测试错误输入。

**执行命令**

````powershell
Set-Location H:/ExamGraph
$env:NO_COLOR='1'
$ids='AGENT-01,AGENT-02,PARSE-04,PARSE-05,ENGINE-10,agent-01'
$fs=(Get-Content -LiteralPath feature_list.json -Encoding utf8 -Raw|ConvertFrom-Json).features
$detail=pnpm -s workflow:context --features $ids; "detail exit=$LASTEXITCODE"
$text=$detail -join "`n"; $detail|Where-Object {$_ -match '^(## |状态说明：|降级：|风险：|依赖：|qa_reports/INDEX|§|核对依赖|feature_list)'}
$refs=@(); $focus=@(); $idx=Get-Content -LiteralPath qa_reports/INDEX.md -Encoding utf8
foreach($id in ($ids.Split(',')|Select-Object -First 5)){
  $item=$fs|Where-Object id -eq $id; $focus+=@($item.id)+$item.dependsOn; $refs+=$item.specRefs
  $sec=($text -split '(?m)^## '|Where-Object {$_.StartsWith("$id ")}); $values=@($item.summary,$item.statusNote,$item.risks,$item.fallback,$item.owner,$item.level,$item.day,$item.priority,$item.track,$item.status,"$($item.hours)h")+$item.specRefs+$item.tasks+$item.artifacts
  foreach($dep in $item.dependsOn){ $values+="${dep}:$(($fs|Where-Object id -eq $dep).status)" }
  foreach($ac in $item.acceptance){ $values+="$($ac.id): $($ac.criterion)`n  check: $($ac.check)`n  evidence: $($ac.evidence)" }
  $missing=@($values|Where-Object {$_ -and !$sec.Contains($_)})
  "$id tasks=$($item.tasks.Count) ACwithCheckAndEvidence=$($item.acceptance.Count) artifacts=$($item.artifacts.Count) missing=$($missing.Count)"; $missing
}
$pending=Get-Content -LiteralPath docs/handoff.md -Encoding utf8
foreach($tag in 'D4','D7','D9'){$row=($pending|Select-String "^\| $tag ·").LineNumber; "$tag row=$row linked=$($text.Contains("${tag}:L$row"))"}
foreach($id in ($focus|Sort-Object -Unique)){$rows=($idx|Select-String "^\| $id \|").LineNumber; if($rows){"$id index=$($rows -join ',') matched=$($text.Contains("${id}:L$($rows -join ',')"))"}}
$spec=pnpm -s workflow:context --features $ids --spec; "spec exit=$LASTEXITCODE"; $spec|Where-Object {$_ -match '^### '}
$source=(Get-Content -LiteralPath examgraph.md -Encoding utf8) -join "`n"; $parts=$source -split '(?m)(?=^#{2,3} )'; $expected=@(); $unique=$refs|Select-Object -Unique
foreach($ref in $unique){$match=@($parts|Where-Object {$_.StartsWith('### '+$ref.Substring(1)+' ')}); if($match.Count -ne 1){throw $ref}; $expected+=$match[0].TrimEnd()}
"refs=$($refs.Count) unique=$($unique.Count) detailHeaders=$(($detail|Where-Object {$_ -match '^## '}).Count) specExact=$(($spec -join "`n") -ceq ($expected -join "`n`n"))"
pnpm -s workflow:context --features 'AGENT-01,NO-99'; "unknown exit=$LASTEXITCODE"
pnpm -s workflow:context --spec; "missing exit=$LASTEXITCODE"
pnpm -s workflow:context --features AGENT-01 --bogus; "wrong flag exit=$LASTEXITCODE"
````

**真实输出**

````text
detail exit=0
feature_list.json · 选中项（非批准）｜待核提示见 docs/handoff.md §十一，已裁决部分以原文为准。
## AGENT-01 · T6 8h · todo · P0/L0 · engineering · packages/agent + apps/api
依赖：DB-01:done, INFRA-02:done；specRefs：§5.1；待核：D7:L414
## AGENT-02 · T6 8h · todo · P0/L0 · engineering · packages/agent
依赖：SCHEMA-01:done, PARSE-05:done, PARSE-10:done；specRefs：§5.9 §5.5 §1.3 §5.1 §7.3 §8.2；待核：另查手册
## PARSE-04 · T2 4h · done · P0/L0 · engineering · packages/docparse
依赖：PARSE-03:done；specRefs：§5.3 §3.2 §5.4 §5.5；待核：另查手册
状态说明：round 2 PASS；D2 备注无 bbox 改造后 round 4 独立实测 AC1–AC3 通过，负责人特批归档（见 qa_reports/INDEX.md）
## PARSE-05 · T2 5h · done · P0/L0 · engineering · packages/docparse + apps/api
依赖：PARSE-03:done；specRefs：§5.3 §2.3 §5.9；待核：另查手册
降级：L0 保留可读的公式线性原文或 Fallback 图片。默认视觉转写验 LaTeX/speech，压缩排期的视觉合成按 §11.1 延至 L1。
## ENGINE-10 · T5 7h · done · P0/L0 · engineering · packages/engine
依赖：ENGINE-04:done, ENGINE-08:done；specRefs：§4.11；待核：D4:L411 D9:L416
风险：阈值 0.62 为初值，须在 TRACK-02 完成后用金标课程校准，校准结果写入 docs/threshold-calibration.md。
§5.1 examgraph.md:819-837
§5.9 examgraph.md:1039-1065
§5.5 examgraph.md:947-956
§1.3 examgraph.md:85-103
§7.3 examgraph.md:1303-1311
§8.2 examgraph.md:1322-1332
§5.3 examgraph.md:861-919
§3.2 examgraph.md:239-298
§5.4 examgraph.md:920-946
§2.3 examgraph.md:175-200
§4.11 examgraph.md:757-816
qa_reports/INDEX.md：DB-01:L8 SCHEMA-01:L9,20 INFRA-02:L11,36,38 PARSE-03:L16,17 PARSE-04:L18,19,21,23 PARSE-05:L29 PARSE-10:L30,31,32,33 ENGINE-08:L40 ENGINE-04:L49 ENGINE-10:L52
核对依赖契约及相关裁决；开发与独立 QA 各跑 pnpm verify，逐 AC 单独取证。
AGENT-01 tasks=5 ACwithCheckAndEvidence=4 artifacts=3 missing=0
AGENT-02 tasks=6 ACwithCheckAndEvidence=6 artifacts=3 missing=0
PARSE-04 tasks=4 ACwithCheckAndEvidence=3 artifacts=1 missing=0
PARSE-05 tasks=6 ACwithCheckAndEvidence=4 artifacts=1 missing=0
ENGINE-10 tasks=6 ACwithCheckAndEvidence=6 artifacts=2 missing=0
D4 row=411 linked=True
D7 row=414 linked=True
D9 row=416 linked=True
DB-01 index=8 matched=True
ENGINE-04 index=49 matched=True
ENGINE-08 index=40 matched=True
ENGINE-10 index=52 matched=True
INFRA-02 index=11,36,38 matched=True
PARSE-03 index=16,17 matched=True
PARSE-04 index=18,19,21,23 matched=True
PARSE-05 index=29 matched=True
PARSE-10 index=30,31,32,33 matched=True
SCHEMA-01 index=9,20 matched=True
spec exit=0
### 5.1 Agent 形态与状态机
### 5.9 模型适配层与任务级路由
### 5.5 结构化输出与提示词
### 1.3 非功能需求
### 7.3 错误码、限流与配额
### 8.2 数据与隐私的四条边界
### 5.3 PPTX 解析（`packages/docparse/src/pptx/`）
### 3.2 课件抽象：DocPage 与 DocBlock
### 5.4 全阶段表（S1–S12）
### 2.3 关键架构决策（ADR）
### 4.11 排期后二次判定："难懂"如何被定义
refs=15 unique=11 detailHeaders=5 specExact=True
未知 feature：NO-99
unknown exit=1
请用 --features 指定 ID，多个 ID 用英文逗号分隔
missing exit=1
Unknown option '--bogus'
wrong flag exit=1
````

**判定**：PASS。五项逐项 missing=0，规格整段匹配且去重；错误三例均退出 1。

### AC3

#### 跨包预览、真实执行及档案对照

**执行命令**

````powershell
Set-Location H:/ExamGraph
$env:NO_COLOR='1'
function fingerprints { Get-ChildItem data/reports/*.json | Sort-Object Name | ForEach-Object { "$($_.Name) $((Get-FileHash $_.FullName).Hash) $($_.LastWriteTimeUtc.Ticks)" } }
$before=fingerprints; $before
$ids='AGENT-01,AGENT-02,ENGINE-06,ENGINE-10,ENGINE-06'
pnpm verify:scope --features $ids --dry-run
"preview exit=$LASTEXITCODE"
pnpm verify:scope --features 'PARSE-09,ENGINE-06' --dry-run
"matrix preview exit=$LASTEXITCODE"
pnpm verify:scope --features $ids
"real exit=$LASTEXITCODE"
$after=fingerprints; $after
"reports unchanged=$(($before -join ',') -ceq ($after -join ','))"
Select-String -LiteralPath scripts/test-parsers.ts,packages/engine/bench/run.ts -Pattern 'no-write|if \(!noWrite\)|await writeFile\(|writeFileSync\(' -Encoding utf8 | ForEach-Object { "$($_.Filename):$($_.LineNumber) $($_.Line)" }
````

**真实输出**

````text
engine-bench.json D1826473100DC98CA5DA99AE7C821DC936BF72D8809ED011F934383826777A91 639326513783459999
parse-matrix.json 553C4EE816BBB281310F5EF54A35E8FC6FA1ECCC43B132EFC9E9A453F47561E9 639325906246866382
$ tsx scripts/verify-scope.ts "--features" "AGENT-01,AGENT-02,ENGINE-06,ENGINE-10,ENGINE-06" "--dry-run"
局部预检 AGENT-01, AGENT-02, ENGINE-06, ENGINE-10（不替代 pnpm verify、逐 AC 取证或独立 QA）
pnpm --filter @examgraph/agent test
pnpm --filter @examgraph/api test
pnpm --filter @examgraph/engine test
pnpm --filter @examgraph/eval test
pnpm bench:engine --no-write
preview exit=0
$ tsx scripts/verify-scope.ts "--features" "PARSE-09,ENGINE-06" "--dry-run"
局部预检 PARSE-09, ENGINE-06（不替代 pnpm verify、逐 AC 取证或独立 QA）
pnpm --filter @examgraph/docparse test
pnpm --filter @examgraph/api test
pnpm test:parsers --no-write
pnpm --filter @examgraph/engine test
pnpm --filter @examgraph/eval test
pnpm bench:engine --no-write
matrix preview exit=0
$ tsx scripts/verify-scope.ts "--features" "AGENT-01,AGENT-02,ENGINE-06,ENGINE-10,ENGINE-06"
局部预检 AGENT-01, AGENT-02, ENGINE-06, ENGINE-10（不替代 pnpm verify、逐 AC 取证或独立 QA）
pnpm --filter @examgraph/agent test
pnpm --filter @examgraph/api test
pnpm --filter @examgraph/engine test
pnpm --filter @examgraph/eval test
pnpm bench:engine --no-write
$ vitest run

 RUN  v5.1.2 H:/ExamGraph/packages/agent


 Test Files  1 passed (1)
      Tests  1 passed (1)
   Start at  17:49:31
   Duration  148ms (import 49%, transform 24%, worker 17%, tests 9%, environment 1%)

$ vitest run

 RUN  v5.1.2 H:/ExamGraph/apps/api

{"level":30,"time":1797068972356,"pid":23968,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
{"level":30,"time":1797068972360,"pid":23968,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":2.7010999999999967,"msg":"request completed"}

 Test Files  6 passed (6)
      Tests  42 passed (42)
   Start at  17:49:31
   Duration  694ms (tests 48%, import 46%, transform 5%, worker 1%)

$ vitest run

 RUN  v5.1.2 H:/ExamGraph/packages/engine


 Test Files  13 passed (13)
      Tests  198 passed (198)
   Start at  17:49:33
   Duration  33.54s (tests 97%, import 2%)

$ vitest run

 RUN  v5.1.2 H:/ExamGraph/packages/eval


 Test Files  3 passed (3)
      Tests  11 passed (11)
   Start at  17:50:07
   Duration  2.73s (tests 92%, import 6%, transform 2%)

$ pnpm --filter @examgraph/engine bench "--no-write"
$ tsx bench/run.ts "--no-write"
30/0.25/sparse samples=100/100 tasks=11 judgments=11 schedule p95=1.077 ms judgment p95=0.070 ms
30/0.25/medium samples=100/100 tasks=10 judgments=8 schedule p95=1.156 ms judgment p95=0.106 ms
30/0.25/dense samples=100/100 tasks=11 judgments=7 schedule p95=1.657 ms judgment p95=0.229 ms
30/0.5/sparse samples=100/100 tasks=22 judgments=18 schedule p95=0.990 ms judgment p95=0.064 ms
30/0.5/medium samples=100/100 tasks=21 judgments=16 schedule p95=1.097 ms judgment p95=0.094 ms
30/0.5/dense samples=100/100 tasks=22 judgments=15 schedule p95=1.337 ms judgment p95=0.196 ms
30/0.75/sparse samples=100/100 tasks=33 judgments=24 schedule p95=1.023 ms judgment p95=0.044 ms
30/0.75/medium samples=100/100 tasks=32 judgments=23 schedule p95=1.119 ms judgment p95=0.094 ms
30/0.75/dense samples=100/100 tasks=34 judgments=23 schedule p95=1.876 ms judgment p95=0.261 ms
60/0.25/sparse samples=100/100 tasks=22 judgments=22 schedule p95=2.488 ms judgment p95=0.130 ms
60/0.25/medium samples=100/100 tasks=23 judgments=16 schedule p95=4.006 ms judgment p95=0.267 ms
60/0.25/dense samples=100/100 tasks=22 judgments=15 schedule p95=7.524 ms judgment p95=0.766 ms
60/0.5/sparse samples=100/100 tasks=42 judgments=37 schedule p95=2.574 ms judgment p95=0.164 ms
60/0.5/medium samples=100/100 tasks=45 judgments=33 schedule p95=5.478 ms judgment p95=0.464 ms
60/0.5/dense samples=100/100 tasks=44 judgments=29 schedule p95=8.469 ms judgment p95=0.935 ms
60/0.75/sparse samples=100/100 tasks=66 judgments=49 schedule p95=2.681 ms judgment p95=0.157 ms
60/0.75/medium samples=100/100 tasks=65 judgments=48 schedule p95=3.637 ms judgment p95=0.369 ms
60/0.75/dense samples=100/100 tasks=66 judgments=46 schedule p95=7.316 ms judgment p95=0.796 ms
120/0.25/sparse samples=100/100 tasks=43 judgments=39 schedule p95=10.944 ms judgment p95=0.629 ms
120/0.25/medium samples=100/100 tasks=44 judgments=33 schedule p95=22.020 ms judgment p95=1.396 ms
120/0.25/dense samples=100/100 tasks=44 judgments=30 schedule p95=44.514 ms judgment p95=3.440 ms
120/0.5/sparse samples=100/100 tasks=86 judgments=70 schedule p95=12.761 ms judgment p95=0.936 ms
120/0.5/medium samples=100/100 tasks=87 judgments=62 schedule p95=22.277 ms judgment p95=1.649 ms
120/0.5/dense samples=100/100 tasks=86 judgments=60 schedule p95=35.834 ms judgment p95=3.466 ms
120/0.75/sparse samples=100/100 tasks=129 judgments=97 schedule p95=8.994 ms judgment p95=0.560 ms
120/0.75/medium samples=100/100 tasks=132 judgments=93 schedule p95=20.058 ms judgment p95=1.543 ms
120/0.75/dense samples=100/100 tasks=131 judgments=91 schedule p95=31.066 ms judgment p95=3.680 ms
[bench:engine] PASS: 27 conditions, 100 samples each, 120-node p95 < 100/200 ms
real exit=0
engine-bench.json D1826473100DC98CA5DA99AE7C821DC936BF72D8809ED011F934383826777A91 639326513783459999
parse-matrix.json 553C4EE816BBB281310F5EF54A35E8FC6FA1ECCC43B132EFC9E9A453F47561E9 639325906246866382
reports unchanged=True
test-parsers.ts:16  *   pnpm test:parsers --no-write       # 只校验不落盘
test-parsers.ts:805     else if (arg === '--no-write') noWrite = true;
test-parsers.ts:852   if (!noWrite) {
test-parsers.ts:854     writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
run.ts:22     if (!args.includes('--no-write')) {
run.ts:26       await writeFile(path, `${JSON.stringify(report, null, 2)}\n`);
````

#### 独立失败传播负例

**执行命令**

````powershell
Set-Location H:/ExamGraph
$env:NO_COLOR='1'
$runner=Join-Path (Get-Location) '.tmp/workflow/qa-wf01/exit23.cjs'; New-Item -ItemType Directory -Force (Split-Path $runner) | Out-Null
Set-Content -LiteralPath $runner -Encoding utf8 -Value 'const a=process.argv.slice(2);console.log("EXEC",a.join(" "));process.exitCode=a[1]==="@examgraph/api"?23:0;'
$saved=$env:npm_execpath
try {
  $env:npm_execpath=$runner
  foreach($flag in @('--dry-run','--dryrun','')) {
    $params=@('node_modules/tsx/dist/cli.mjs','scripts/verify-scope.ts','--features','AGENT-01,AGENT-02,ENGINE-10'); if($flag){$params+=$flag}
    node @params; "mode=[$flag] exit=$LASTEXITCODE"
  }
} finally { $env:npm_execpath=$saved }
pnpm -s verify:scope --features 'AGENT-01,WRONG-99'; "bad id exit=$LASTEXITCODE"
````

**真实输出**

````text
局部预检 AGENT-01, AGENT-02, ENGINE-10（不替代 pnpm verify、逐 AC 取证或独立 QA）
pnpm --filter @examgraph/agent test
pnpm --filter @examgraph/api test
pnpm --filter @examgraph/engine test
mode=[--dry-run] exit=0
Unknown option '--dryrun'
mode=[--dryrun] exit=1
局部预检 AGENT-01, AGENT-02, ENGINE-10（不替代 pnpm verify、逐 AC 取证或独立 QA）
pnpm --filter @examgraph/agent test
pnpm --filter @examgraph/api test
pnpm --filter @examgraph/engine test
EXEC --filter @examgraph/agent test
EXEC --filter @examgraph/api test
预检中止：pnpm --filter @examgraph/api test (23)
mode=[] exit=23
未知 feature：WRONG-99
bad id exit=1
````

#### 离线矩阵不写回实测

**执行命令**

````powershell
Set-Location H:/ExamGraph
$env:NO_COLOR='1'
$p='data/reports/parse-matrix.json'
function showMatrix { "$((Get-FileHash -LiteralPath $p).Hash) $((Get-Item -LiteralPath $p).LastWriteTimeUtc.Ticks)" }
showMatrix
pnpm test:parsers --no-write --skip-render
"offline matrix exit=$LASTEXITCODE"
showMatrix
````

**真实输出**

````text
553C4EE816BBB281310F5EF54A35E8FC6FA1ECCC43B132EFC9E9A453F47561E9 639325906246866382
$ tsx scripts/test-parsers.ts "--no-write" "--skip-render"
== PARSE-11 解析回归矩阵（8 门真实课程 + 4 类畸形/大输入） ==
Warning: TT: undefined function: 3
Warning: TT: undefined function: 3
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: TT: undefined function: 32
  [PPTX] computer-networks  pages=144 text=1106 img=115 formula= 0 tables= 2 vlm= 67 fail=0/144 partial=0(u=0/f=0) blank=0 bbox=1256/1256 parse=2098ms render=skipped
  [PDF ] data-structures    pages=  6 text=   6 img=  0 formula= 0 tables= 0 vlm=  0 fail=0/6 partial=0(u=0/f=0) blank=0 bbox=6/6 parse=314ms render=native_pdf
  [PDF ] linear-algebra     pages=116 text=3975 img=  0 formula= 0 tables= 0 vlm=  0 fail=0/116 partial=0(u=0/f=0) blank=0 bbox=3975/3975 parse=1420ms render=native_pdf
  [PPTX] probability        pages= 39 text= 202 img= 93 formula= 0 tables= 0 vlm= 47 fail=0/39 partial=0(u=0/f=0) blank=0 bbox=295/295 parse=394ms render=skipped
  [PPTX] microeconomics     pages= 12 text=  77 img= 16 formula= 0 tables= 0 vlm= 16 fail=0/12 partial=0(u=0/f=0) blank=0 bbox=93/93 parse=77ms render=skipped
  [PPTX] physiology         pages= 13 text=  58 img=  7 formula= 0 tables= 0 vlm=  7 fail=0/13 partial=0(u=0/f=0) blank=0 bbox=65/65 parse=53ms render=skipped
  [PDF ] jurisprudence      pages=130 text=4546 img=  0 formula= 0 tables= 0 vlm=  0 fail=0/130 partial=0(u=0/f=0) blank=0 bbox=4546/4546 parse=746ms render=native_pdf
  [PDF ] modern-history     pages= 18 text= 483 img=  0 formula= 0 tables= 0 vlm=  0 fail=0/18 partial=0(u=0/f=0) blank=0 bbox=483/483 parse=72ms render=native_pdf

== 畸形与大输入回归（4 例） ==
  PASS  bad_zip        命中结构化 415 拒绝 3/3（empty_zip:not_a_pptx, corrupt_zip:corrupt_zip, legacy_ppt:legacy_ppt）
  PASS  missing_rels   结构化 415 诊断（reason=missing_relationships）
  PASS  long_text      页数=5 总字符=110558 schema合法=true 失败页=0
  PASS  many_images    抽取图片=190 候选=190 实际VLM调用=120/120

汇总：8 门合计 478 页，失败页 0（最大逐课失败率 0.00% ≤ 10%），PPTX 坐标合法率 100.00%，PPTX 转换 0/4（失配 0，率=N/A）

PARSE-11 门禁全部通过
offline matrix exit=0
553C4EE816BBB281310F5EF54A35E8FC6FA1ECCC43B132EFC9E9A453F47561E9 639325906246866382
````

**判定**：PASS。预览无实际执行；跨包真实运行与模拟次项失败的证据分开，后者保留退出码 23；矩阵的补测仅针对不落盘，显式跳过外部渲染。

### AC4

**检查**：HEAD 与候选的产品、规则、验收历史和脚本对照；新增测试及真实 JSON Schema 只读检查。规则原文比对剔除旧历史摘要与导航指针，归档结论另核索引。

**执行命令**

````powershell
Set-Location H:/ExamGraph
$env:NO_COLOR='1'
git status -sb --untracked-files=normal
git diff --name-status HEAD
git diff --check HEAD; "diff check exit=$LASTEXITCODE"
git diff --exit-code HEAD -- apps packages data feature_list.json examgraph.md qa_template.md qa_reports .github pnpm-lock.yaml pnpm-workspace.yaml; "protected paths exit=$LASTEXITCODE"
$base=(git show HEAD:package.json) -join "`n"|ConvertFrom-Json; $current=Get-Content -LiteralPath package.json -Raw -Encoding utf8|ConvertFrom-Json
$added=$current.scripts.psobject.Properties.Name|Where-Object {$_ -notin $base.scripts.psobject.Properties.Name}; "added=$($added -join ',')"; $added|ForEach-Object {$current.scripts.psobject.Properties.Remove($_)}
"original package.json including every script equal=$(($base|ConvertTo-Json -Depth 8 -Compress) -ceq ($current|ConvertTo-Json -Depth 8 -Compress))"; "verify=$($current.scripts.verify)"
$old=(git show HEAD:AGENTS.md) -join "`n"; $now=(Get-Content -LiteralPath AGENTS.md -Encoding utf8) -join "`n"
foreach($section in '3.1','3.2','3.3','3.4','3.5','5','6'){
  $check=@($old -split "`n" | Where-Object {$_ -match ('^#{2,3} '+[regex]::Escape($section)+'\.? ')})[0..0] -join ''
  $part=($old.Substring($old.IndexOf($check)) -split '(?m)\n#{2,3} ')[0]; $lines=@($part -split "`n"|Where-Object {$_ -and $_ -notlike '- **历史补救**' -and $_ -notlike '已裁决设计决策见*'})
  $omitted=@($lines|Where-Object {!$now.Contains($_)}); "section=$section oldLines=$($lines.Count) missing=$($omitted.Count)"; $omitted
}
Select-String -LiteralPath AGENTS.md -Encoding utf8 -Pattern '局部检查不替代|开发方和验收方分别执行'|ForEach-Object {$_.Line}
Select-String -LiteralPath qa_reports/INDEX.md -Encoding utf8 -Pattern '^\| (INFRA-01|INFRA-02|SCHEMA-01) \| 2 ' | ForEach-Object {$_.Line}
pnpm exec vitest run scripts/verify-scope.test.ts scripts/workflow-context.test.ts --reporter=verbose; "new tests exit=$LASTEXITCODE"
pnpm schema:check; "schema exit=$LASTEXITCODE"
````

**真实输出**

````text
## dev...origin/dev
 M AGENTS.md
 M docs/handoff.md
 M docs/kickoff_prompt.md
 M package.json
?? docs/workflow-optimization.md
?? scripts/verify-scope.test.ts
?? scripts/verify-scope.ts
?? scripts/workflow-context.test.ts
?? scripts/workflow-context.ts
?? scripts/workflow-manifest.ts
warning: in the working copy of 'docs/kickoff_prompt.md', LF will be replaced by CRLF the next time Git touches it
M	AGENTS.md
M	docs/handoff.md
M	docs/kickoff_prompt.md
M	package.json
warning: in the working copy of 'docs/kickoff_prompt.md', LF will be replaced by CRLF the next time Git touches it
diff check exit=0
protected paths exit=0
added=workflow:context,verify:scope
original package.json including every script equal=True
verify=pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
section=3.1 oldLines=2 missing=0
section=3.2 oldLines=7 missing=0
section=3.3 oldLines=5 missing=0
section=3.4 oldLines=2 missing=0
section=3.5 oldLines=9 missing=0
section=5 oldLines=9 missing=0
section=6 oldLines=7 missing=0
- 开发方和验收方分别执行全量检查。同批同基线仅验收方的**附加检查**原文可在一份报告归档、其余引用路径与小节；逐 AC 证据不得共用。人工凭据、Gate 与汇总按模板 §3.5、第四部分执行。
`pnpm verify`：lint → typecheck → test → check:boundaries → check:strict → check:strict --negative。改 Zod 另跑 `pnpm schema:export && pnpm schema:check`。局部检查不替代全量或独立 QA。长日志分角色保存到 `.tmp/workflow/`，保留退出码；对话仅列关键结果、跳过项、失败原文与路径，正式报告按模板留全证据。
| SCHEMA-01 | 2 | 2026-12-09 / T1 | PASS | — | — | 已归档；D2 schema 契约扩展通过独立验收 |
| INFRA-01 | 2 | 2026-12-10 / T1 | PASS | — | — | 已归档；round 1 的 `.worktrees` lint 阻断已由 `a065333` 的 eslint 忽略解除，`pnpm verify` 原命令六阶段全绿 |
| INFRA-02 | 2 | 2026-12-10 / T1 | PASS | — | — | 已归档；AC2 改用 `cjk-fonts.pptx` + `mixed-shapes.pptx` 两份不同样本（`1541180`），文本层/墨迹/重复行分别成立 |

 RUN  v5.1.2 H:/ExamGraph

 ✓ scripts/workflow-context.test.ts > workflow context > 只输出选中 feature 的执行上下文和固定门禁 5ms
 ✓ scripts/workflow-context.test.ts > workflow context > 只列 todo 且所有前置已完成的候选；另列进行、阻塞和送验项，按数字排日 1ms
 ✓ scripts/workflow-context.test.ts > workflow context > 保留每项工时、风险、例外、任务及逐条验收原文，依赖附状态 6ms
 ✓ scripts/workflow-context.test.ts > workflow context > 相似章节精确定位；共享章节只读一次，保留子标题，引用失效时显式报错 1ms
 ✓ scripts/workflow-context.test.ts > workflow context > 真实清单中每个 specRef 都能定位到唯一章节，候选与详情远小于原清单 5ms
 ✓ scripts/workflow-context.test.ts > workflow context > 识别手册中的缩写、整组和具体 ID，不把选中 ID 当作已批准 10ms
 ✓ scripts/workflow-context.test.ts > workflow context > 只用待裁决表生成提醒，已裁决的 D1 不回流；历史按 ID 标行号 2ms
 ✓ scripts/workflow-context.test.ts > workflow context > 兼容 PowerShell 合并参数，大小写和重复项；未知 ID 直接报错 2ms
 ✓ scripts/workflow-context.test.ts > workflow context > CLI 无参仅返回概览；错误参数不生成内容 685ms
 ✓ scripts/verify-scope.test.ts > scope verification plan > 为引擎基准只加入一次引擎测试和基准命令 2ms
 ✓ scripts/verify-scope.test.ts > scope verification plan > 为 schema 变更附加 schema 漂移检查 1ms
 ✓ scripts/verify-scope.test.ts > scope verification plan > 按清单 owner 和 artifacts 取并集，不漏 API、媒体和评估包，批内去重 5ms
 ✓ scripts/verify-scope.test.ts > scope verification plan > 快速检查不覆盖已归档基准或解析矩阵，不拿试标代替主金标 5ms
 ✓ scripts/verify-scope.test.ts > scope verification plan > 全清单逐项有方案；错误工作区不能被 pnpm 的零匹配静默跳过 5ms
 ✓ scripts/verify-scope.test.ts > scope verification plan > CLI 预览不执行；拼错参数不执行；实际执行保留首次失败退出码并停止 731ms

 Test Files  2 passed (2)
      Tests  15 passed (15)
   Start at  17:53:34
   Duration  908ms (tests 97%, import 2%, transform 1%, worker 1%)

new tests exit=0
$ tsx scripts/export-json-schema.ts --check
== JSON Schema 一致性校验（Zod 即时输出 vs schemas/*.json） ==

  PASS  BBox                   一致
  PASS  DocBlock               一致
  PASS  DocDiagnostic          一致
  PASS  DocPage                一致
  PASS  Evidence               一致
  PASS  Chapter                一致
  PASS  KnowledgeNode          一致
  PASS  KnowledgeEdge          一致
  PASS  ExamQuestion           一致
  PASS  ScopeSignal            一致
  PASS  HomeworkItem           一致
  PASS  CourseGraph            一致
  PASS  LectureSection         一致
  PASS  Lecture                一致
  PASS  DiagramNode            一致
  PASS  DiagramEdge            一致
  PASS  DiagramSpec            一致
  PASS  AudioSegment           一致
  PASS  AudioAsset             一致
  PASS  VoiceProfile           一致
  PASS  EdgeEdit               一致
  PASS  UserEdits              一致
  PASS  UserStudyState         一致
  PASS  LearningEvent          一致
  PASS  PlanParams             一致
  PASS  ExplainCard            一致
  PASS  PlanTask               一致
  PASS  ConfusionFactors       一致
  PASS  PlanDesign             一致
  PASS  Plan                   一致
  PASS  QuizItem               一致
  PASS  QuizItemValidated      一致

全部 32 个 schema 一致
schema exit=0
````

**判定**：PASS。受保护路径与所有既有根脚本未变；新增测试和契约校验分别退出 0。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | PASS | 验收方独立执行，退出 0；9 个工作区及根测试共 676 项通过，原文见下。 |
| 公开契约及 ADR-3 | PASS | 下方受保护路径 git 状态为空，三个包 85 个文件零违规；AC4 额外直接检查 32 个导出。未改动 Zod，不运行会写回产物的 schema:export。 |
| 无密钥入库 | PASS | 十文件候选常见凭据字面量零命中，结合实际变更查看；`.env.local` 与临时日志均已忽略。检查限于本次候选。 |
| 同一基线 | PASS | §四与下方校验的 HEAD、清单散列、十项文件逐项一致。 |

### 全量检查

**执行命令**（验收方独立进程，末尾查看最后 12 行；下文直接归档该进程重定向的完整 stdout/stderr，含该尾段）

````powershell
Set-Location H:/ExamGraph; node -v; pnpm -v; $env:NO_COLOR='1'; New-Item -ItemType Directory -Force .tmp/workflow/qa-wf01 | Out-Null; pnpm verify *> .tmp/workflow/qa-wf01/verify.log; $rc=$LASTEXITCODE; "exit=$rc" | Tee-Object -FilePath .tmp/workflow/qa-wf01/verify.code; Get-Content .tmp/workflow/qa-wf01/verify.log -Tail 12 -Encoding utf8; exit $rc
````

**版本输出**

````text
v22.20.0
11.1.3
````

**读取全量原始日志与退出码**

````powershell
Set-Location H:/ExamGraph
Get-Content -LiteralPath .tmp/workflow/qa-wf01/verify.log -Encoding utf8
Get-Content -LiteralPath .tmp/workflow/qa-wf01/verify.code -Encoding utf8
````

**真实输出**

````text
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
Scope: 9 of 10 workspace projects
packages/schema typecheck$ tsc --noEmit -p tsconfig.json
packages/schema typecheck: Done
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
apps/web typecheck$ vue-tsc --noEmit -p tsconfig.json
packages/db typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck: Done
packages/media typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck: Done
apps/web typecheck: Done
packages/db typecheck: Done
packages/media typecheck: Done
packages/agent typecheck$ tsc --noEmit -p tsconfig.json
packages/eval typecheck$ tsc --noEmit -p tsconfig.json
packages/agent typecheck: Done
packages/eval typecheck: Done
apps/api typecheck$ tsc --noEmit -p tsconfig.json
apps/api typecheck: Done
$ pnpm -r test && vitest run
Scope: 9 of 10 workspace projects
packages/schema test$ vitest run
packages/schema test:  RUN  v5.1.2 H:/ExamGraph/packages/schema
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  81 passed (81)
packages/schema test:    Start at  17:47:50
packages/schema test:    Duration  275ms (import 57%, tests 26%, transform 14%, worker 3%)
packages/schema test: Done
apps/web test$ vitest run
packages/db test$ vitest run
packages/docparse test$ vitest run
packages/engine test$ vitest run
packages/db test:  RUN  v5.1.2 H:/ExamGraph/packages/db
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/packages/engine
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/packages/docparse
apps/web test:  RUN  v5.1.2 H:/ExamGraph/apps/web
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/docparse test:    Start at  17:47:51
packages/docparse test:    Duration  1.01s (tests 47%, import 42%, transform 6%, worker 5%)
packages/docparse test: Done
packages/media test$ vitest run
packages/media test:  RUN  v5.1.2 H:/ExamGraph/packages/media
packages/media test:  Test Files  1 passed (1)
packages/media test:       Tests  1 passed (1)
packages/media test:    Start at  17:47:52
packages/media test:    Duration  164ms (import 48%, transform 25%, worker 17%, tests 9%, environment 1%)
packages/media test: Done
apps/web test:  Test Files  1 passed (1)
apps/web test:       Tests  1 passed (1)
apps/web test:    Start at  17:47:51
apps/web test:    Duration  1.39s (environment 80%, import 16%, transform 2%, tests 2%)
apps/web test: Done
packages/db test:  Test Files  2 passed (2)
packages/db test:       Tests  44 passed (44)
packages/db test:    Start at  17:47:51
packages/db test:    Duration  2.52s (tests 54%, import 44%, worker 1%, transform 1%)
packages/db test: Done
packages/engine test:  Test Files  13 passed (13)
packages/engine test:       Tests  198 passed (198)
packages/engine test:    Start at  17:47:51
packages/engine test:    Duration  33.84s (tests 95%, import 4%, transform 1%, worker 1%)
packages/engine test: Done
packages/eval test$ vitest run
packages/agent test$ vitest run
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/packages/agent
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/packages/eval
packages/agent test:  Test Files  1 passed (1)
packages/agent test:       Tests  1 passed (1)
packages/agent test:    Start at  17:48:25
packages/agent test:    Duration  166ms (import 46%, transform 24%, worker 21%, tests 9%, environment 1%)
packages/agent test: Done
packages/eval test:  Test Files  3 passed (3)
packages/eval test:       Tests  11 passed (11)
packages/eval test:    Start at  17:48:25
packages/eval test:    Duration  2.79s (tests 92%, import 6%, transform 2%)
packages/eval test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/apps/api
apps/api test: {"level":30,"time":1797068909370,"pid":83020,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1797068909373,"pid":83020,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":2.8303999999999974,"msg":"request completed"}
apps/api test:  Test Files  6 passed (6)
apps/api test:       Tests  42 passed (42)
apps/api test:    Start at  17:48:28
apps/api test:    Duration  685ms (import 47%, tests 47%, transform 4%, worker 2%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph


 Test Files  11 passed (11)
      Tests  105 passed (105)
   Start at  17:48:29
   Duration  5.68s (tests 93%, import 5%, transform 1%)

$ tsx scripts/check-boundaries.ts
== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==

[packages/schema] 扫描 13 个源文件，命中 0 处

[packages/engine] 扫描 30 个源文件，命中 0 处

[packages/docparse] 扫描 42 个源文件，命中 0 处

合计：85 个文件，0 处违规（允许范围：0）
$ tsx scripts/check-strict.ts
== 严格模式正向验证（真实代码零错误） ==
PASS  根 tsconfig 无错误
$ tsx scripts/check-strict.ts "--negative"
== 严格模式反例验证（探针必须被 tsc 抓到） ==
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
.tmp/strict-IuLiOg/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-IuLiOg/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-IuLiOg/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-IuLiOg/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
exit=0
````

**判定**：PASS。原根命令用 `&&` 串联，后续阶段全部执行且整体退出 0，因此 lint、typecheck、test、check:boundaries、check:strict、check:strict --negative 六项均为 0；负探针内部 `tsc 2` 为预期诊断。

### 契约、候选与凭据

**执行命令**

````powershell
Set-Location H:/ExamGraph
$ErrorActionPreference='Stop'
$manifest='.tmp/workflow/candidate.sha256'; $expected='8E8A68129E2043CE672078C9774862C4D19DEC1813EAE9622F8192BD45881B3D'
git rev-parse HEAD
$hash=(Get-FileHash -LiteralPath $manifest).Hash; "candidate=$hash"; if($hash -ne $expected){throw 'wrong manifest'}
$paths=@(); Get-Content -LiteralPath $manifest -Encoding utf8 | ForEach-Object {$sum,$p=$_ -split '  '; if((Get-FileHash -LiteralPath $p).Hash -ne $sum){throw $p}; $paths+=$p; "MATCH $p" }
$patterns='(?i)(?:postgres(?:ql)?|mysql|redis)://[^\s/]+:[^\s/]+@|(?:api[_-]?key|access[_-]?token|secret[_-]?key|password)\s*[:=]\s*["''][^"''\s]{6,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\b(?:AKIA|ASIA)[0-9A-Z]{16}\b|\bsk-[a-zA-Z0-9_-]{20,}'
$hits=@(Select-String -LiteralPath $paths -Pattern $patterns -Encoding utf8); "checked=$($paths.Count) credential-patterns=$($hits.Count)"; $hits | ForEach-Object {"$($_.Filename):$($_.LineNumber)"}
$protected=@(git status --porcelain --untracked-files=all -- packages apps data qa_reports feature_list.json examgraph.md qa_template.md .github pnpm-lock.yaml pnpm-workspace.yaml ':!qa_reports/WORKFLOW-01-round1.md'); "protected status lines=$($protected.Count) git exit=$LASTEXITCODE"; $protected
git check-ignore .env.local .tmp/workflow/qa-wf01/verify.log; "ignore exit=$LASTEXITCODE"
````

**真实输出**

````text
d8486ff7ed74cb77cff9bcf0898be29b7a18fa01
candidate=8E8A68129E2043CE672078C9774862C4D19DEC1813EAE9622F8192BD45881B3D
MATCH AGENTS.md
MATCH docs/handoff.md
MATCH docs/kickoff_prompt.md
MATCH docs/workflow-optimization.md
MATCH package.json
MATCH scripts/verify-scope.test.ts
MATCH scripts/verify-scope.ts
MATCH scripts/workflow-context.test.ts
MATCH scripts/workflow-context.ts
MATCH scripts/workflow-manifest.ts
checked=10 credential-patterns=0
protected status lines=0 git exit=0
.env.local
.tmp/workflow/qa-wf01/verify.log
ignore exit=0
````

**判定**：PASS。候选十项逐项匹配，未发现公开契约、受保护文件或密钥方面的异常。

## 八、规格疑问

无。WORKFLOW-01 是流程维护标识，本报告不变更任何产品项的状态、特批或下一批授权。

## 九、结论摘要

WORKFLOW-01 round 1：AC1–AC4 与附加检查均 PASS，无阻塞或受影响的产品项。
本次验收只证明上下文与预检工作流有效，不代替产品逐项 QA；后续范围仍需负责人确认。
