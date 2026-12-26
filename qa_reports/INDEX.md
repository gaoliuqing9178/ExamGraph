# 验收报告汇总（INDEX）

> 维护者：父 Agent。每次子代理验收后追加一行，**只增不改**。
> 格式遵循 `qa_template.md` §4.1。

| feature_id | 轮次 | 进展日期 | 判定 | 未过 AC | 阻塞点 | 下次动作 |
|---|---|---|---|---|---|---|
| DB-01 | 1 | 2026-12-08 / T1 | PASS | — | — | 已归档；可进下一个 feature |
| SCHEMA-01 | 1 | 2026-12-08 / T1 | PASS（开发 Agent 自评，**未经独立验收**） | — | — | 补派子代理独立验收，以既有报告为待验证声明 |
| INFRA-01 | — | 2026-12-08 / T1 | 无报告（开发 Agent 自评） | — | — | 补派子代理独立验收 |
| INFRA-02 | — | 2026-12-08 / T1 | 无报告（开发 Agent 自评） | — | — | 补派子代理独立验收 |
| TRACK-01 | 1 | 2026-12-08 / T1 | FAIL | AC1,AC4 | OpenStax 两门样本含「禁止生成式 AI 摄取」条款且图片为 CC BY-NC-SA；AC4（双人标注独立性）无法由工具验证 | 换掉微观经济/生理学两门样本；AC4 拆为 AC4（规范完备，机器可判）+ AC5（κ ≥ 0.70，需独立凭据）；补录负责人声明后开 round 2 |
| TRACK-01 | 2 | 2026-12-08 / T1 | PASS | — | — | 已归档；可进下一个 feature |
| PARSE-02 | 1 | 2026-12-08 / T2 | PASS | — | — | 验收方指出守卫缺口（rels 顺序与 sldIdLst 同序时挡不住错误实现）→ 补 2 条 rels 乱序守卫后开 round 2 |
| PARSE-02 | 2 | 2026-12-08 / T2 | PASS | — | — | 已归档；规格 §5.3 第 3 步措辞待负责人裁决（见下） |
| PARSE-03 | 1 | 2026-12-09 / T2 | FAIL | AC1 | 指标用例超过 Vitest 默认 5 s，`pnpm verify` 红；合成夹具未随 builder 重建 | 指标用例加 60 s 超时、重建夹具、备注期望改为从夹具源码派生、真值缺失由 skip 改为 fail 后开 round 2 |
| PARSE-03 | 2 | 2026-12-09 / T2 | PASS | — | — | 已归档；指标用例连续 3 次 5.8–5.9 s 通过，208 页 1478 单元 P/R=1.0000 |
| PARSE-04 | 1 | 2026-12-09 / T2 | FAIL（自身 AC 全过；同基线 `pnpm verify` 未通过） | — | 同基线 PARSE-03 AC1 超时导致 `pnpm verify` 红 | 随 PARSE-03 修复后开 round 2 |
| PARSE-04 | 2 | 2026-12-09 / T2 | PASS | — | — | 已归档 |
| SCHEMA-01 | 2 | 2026-12-09 / T1 | PASS | — | — | 已归档；D2 schema 契约扩展通过独立验收 |
| PARSE-04 | 3 | 2026-12-09 / T2 | FAIL | AC1 | 本轮未核对 manifest 中真实 PPTX 逐页备注真值 | 由新验收方开 round 4，重跑 AC1–AC3 及附加检查 |
| PARSE-01 | 2 | 2026-12-09 / T2 | FAIL | AC3 | 三份真实 PDF 首页的标题行均被标为正文；AC1 整份汇总已达标 | 按负责人裁决增加紧凑标题识别，开 round 3 独立复验 |
| PARSE-04 | 4 | 2026-12-09 / T2 | PASS（负责人特批归档；round 4 报告未落盘） | — | — | 独立实测 AC1–AC3 通过；负责人接受未落盘报告，保留 round 3 历史判定 |
| PARSE-01 | 3 | 2026-12-09 / T2 | PASS（负责人特批归档；报告草稿证据不完整） | — | — | 独立实测 AC1–AC4 通过；负责人接受草稿缺项，保留 round 2 历史判定 |
| PARSE-06 | 1 | 2026-12-10 / T3 | PASS（附非阻塞规格疑问） | — | 实现「同桶内先 y 后 x」与 §3.2 规则 4 字面「桶内按 x 升序」不一致，AC 未覆盖 | 负责人裁决按规格字面改 → 改实现并补守卫后开 round 2 |
| PARSE-06 | 2 | 2026-12-10 / T3 | PASS | — | — | 已归档；桶内 x 升序 + 同桶异行/59%-61% 合并边界守卫 |
| PARSE-07 | 1 | 2026-12-10 / T3 | PASS（附非阻塞 task 缺口） | — | task 4 的 `CourseGraph.docs[].layoutMismatch` 无调用点 | 归属 PARSE-08 的「复用 PARSE-07 判定记录失配」，已记入 handoff §十一 |
| PARSE-07 | 2 | 2026-12-10 / T3 | PASS | — | — | 已归档；真实 4 课件 208 页 1709 块 bbox 全在 [0,1] |
| PARSE-05 | 1 | 2026-12-10 / T2 | PASS（附 2 条非阻塞规格疑问） | — | — | 已归档；AC2「显示端渲染器」口径与新公式样本上游版权已由负责人终审通过（2026-12-10），可提交 |
| PARSE-10 | 1 | 2026-12-10 / T3 | BLOCKED | AC3 | 仓库内仅 6 幅独立解剖图（不足 10 幅），且真实 vision 调用未获授权（环境有 `DASHSCOPE_API_KEY` 但外发图片需显式授权） | 已开 round 2 |
| PARSE-10 | 2 | 2026-12-10 / T3 | BLOCKED | AC3 | 同 round 1；AC1/AC2/AC4 复验 PASS | 按裁决放宽规则 ③、120 上限改按 docId 分组、同步 §5.3 措辞后开 round 3 |
| PARSE-10 | 3 | 2026-12-10 / T3 | BLOCKED | AC3 | 同上；AC1/AC2/AC4 复验 PASS（含两门课合并调用各 120 次、真实样本调用量未超上限） | **AC3 已连续三轮阻塞，建议负责人升级裁决**（补 ≥10 幅授权解剖图 + 接线 provider，或拆分 AC3）；另记：页内重复 `blockId` 时实际调用可达 121 次（现解析器产物不产生页内重复 id） |
| PARSE-10 | 4 | 2026-12-11 / T3 | PASS | — | — | 已归档；补 6 幅 Servier Medical Art（CC BY 4.0）解剖图共 12 幅，经授权实测 `qwen3-vl-plus` 本课 6/6（100%）/ 全体 12/12（100%），并加固页内重复 `blockId` 上限 120 |
| ENGINE-01 | 1 | 2026-12-10 / T4 | PASS（附 1 条非阻断 task 疑问） | — | task 6 的「确认 / 基线版本冲突检查」无函数级产物 | 负责人裁决归属 API-01/WEB-11，已改 `feature_list.json` 措辞；代码 commit `d2ea2b9` 已合入 dev |
| INFRA-01 | 1 | 2026-12-10 / T1 | BLOCKED（3 条 AC 均 PASS） | — | 主仓 `pnpm lint` 被仓内其他 agent 的 `.worktrees/` 阻断（218 个 TSConfigRootDirs 错误） | `eslint.config.js` 增加 `**/.worktrees/**` 忽略后主仓 `pnpm verify` 退出码 0，待开 round 2 复验归档 |
| INFRA-02 | 1 | 2026-12-10 / T1 | BLOCKED | AC1,AC2,AC3 | Docker daemon 不可达（npipe 不存在） | 启动 Docker Desktop 后开 round 2；另需处理「两份样本 SHA256 相同」与 `verify:s3` 离线假阳性 |
| INFRA-01 | 2 | 2026-12-10 / T1 | PASS | — | — | 已归档；round 1 的 `.worktrees` lint 阻断已由 `a065333` 的 eslint 忽略解除，`pnpm verify` 原命令六阶段全绿 |
| INFRA-02 | 2 | 2026-12-10 / T1 | PASS | — | — | 已归档；AC2 改用 `cjk-fonts.pptx` + `mixed-shapes.pptx` 两份不同样本（`1541180`），文本层/墨迹/重复行分别成立 |
| ENGINE-09 | 1 | 2026-12-11 / T5 | PASS | — | — | 已归档；独立黑盒验收 AC1–AC4 全过（1000 次唯一、48/48 变体、等号与 `0`/`-200` 容差边界、纯计算 0 网络调用） |
| ENGINE-08 | 1 | 2026-12-11 / T5 | PASS | — | — | 已归档；独立黑盒验收 AC1–AC4 全过（Beta 未舍入存储、硬先修上限及 `manual` 例外、自检失败移出 `done` 产信号、1000 次随机更新 0 越界） |
| ENGINE-02 | 1 | 2026-12-11 / T4 | PASS | — | — | 已归档；独立黑盒验收 AC1–AC5 全过（随机 200 组 I1/I2 违例 0、50 次及跨进程确定性、100 组及固定/软边 1-swap、零/负净预算与 `pPost<=pFloor` 边界） |
| PARSE-09 | 1 | 2026-12-11 / T3 | FAIL | AC2 | `hasDeliverableContent` 未排除 `block.kind === 'note'`，带演讲者备注的畸形页残留 `note` 块被误判为 `usablePartial`、`failedCount=0` | 排除 `kind === 'note'` 并补带备注畸形页守卫，同步顺带加固 `parsePdf` 打开异常与混合 PDF 提示后开 round 2 复验 |
| PARSE-11 | 1 | 2026-12-11 / T4 | FAIL | AC1 | 干净 8 门实测全绿，但受上游 `PARSE-09` 缺陷传导，带备注真实样本 `microeconomics` 破坏 2/12 页（16.7% > 10%）后 CI 门禁仍报 `passed: true` | 随 `PARSE-09` 修复后补带备注 12 页 >10% 门禁守卫并重跑 `pnpm test:parsers --require-render`，开 round 2 复验 |
| PARSE-08 | 1 | 2026-12-10 / T3 | FAIL | AC1 | （历史补录，已随 PR #2 归档）8 份 PPTX 技术转换全过，但仓库内仅 4 份独立授权真实样本 | 补 4 份独立授权真实 PPTX 入 `manifest.supplementalPptx` 并引入 Postgres advisory lock 后开 round 2 |
| PARSE-08 | 2 | 2026-12-11 / T3 | PASS | — | — | （历史补录）已归档；8 份独立授权 PPTX 转换 2.66–9.47 s 全过、3 进程并发峰值 1、90 s 超时清理与容器不可用降级全过 |
| PARSE-09 | 2 | 2026-12-11 / T3 | PASS | — | — | 已归档；独立黑盒复验 AC1–AC3 全过，带演讲者备注 21 页畸形页与 §9.4 混合口径、损坏 PDF 422 映射及混合 PDF 提示全部闭环 |
| PARSE-11 | 2 | 2026-12-11 / T4 | PASS | — | — | 已归档；8 门 478 页 0 失败、PPTX 坐标 1709/1709（100%）、原生 PDF 9004/9004（100%）、PPTX 转换 4/4 失配 0%，`microeconomics`/`physiology` 带备注变异门禁实测阻断，`parse-matrix.json` `/eval` 契约零违例 |
| ENGINE-03 | 1 | 2026-12-11 / T4 | PASS | — | — | 已归档；200 组先修顺序 1969 次与逐日容量 830 次检查零违例，长节点 36/54 分拆分及四类会话边界通过 |
| ENGINE-04 | 1 | 2026-12-11 / T4 | PASS | — | — | 已归档；200 组 9567 个正收益候选互斥覆盖，30 候选冲刺恰 8，保底闭包优先及 60% 告警边界通过 |
| ENGINE-07 | 1 | 2026-12-11 / T5 | PASS | — | — | 已归档；200 组权重和最大误差 1.7053025658242404e-13，三路范围外折扣 1:0.9、缺真题降级与四类估时单调/15–90 边界通过 |
| ENGINE-05 | 1 | 2026-12-11 / T4 | PASS | — | — | 已归档；500 组 I1/I2/I3/I4/I6/I7 零违例，I2 最小反例 [1,1] 可重放；I5 按负责人裁决作诊断，4 对超限含 2 对非豁免，固定 Ê57→50 反例完整保留 |
| ENGINE-10 | 1 | 2026-12-12 / T5 | PASS | — | — | 自主开发第一轮归档；6 条 AC 全 PASS，20 次 I8、27 条因子断言、40/24 预算、200 对单调性零违例；Docker 就绪后全量 651 条测试通过。输出回灌超额 force_on 告警重复作为非阻断观察留档 |
| ENGINE-06 | 1 | 2026-12-12 / T5 | PASS | — | — | 自主开发第二轮归档；4 条 AC 全 PASS，27 工况各 100 次，三次输入/结果摘要一致，100/200 ms 边界六例退出码正确；独立 `pnpm verify` 661 条测试通过、32 个 schema 一致。远端 GitHub Actions 尚未执行 |

| AGENT-02 | 1 | 2026-12-12 / T6 | FAIL | AC1,AC4 | 同模型同温度核验缺守卫，超时后返回的确定 usage 漏记 | 已修复并开 round 2，原失败报告保留 |
| AGENT-01 | 1 | 2026-12-12 / T6 | FAIL（AC1–AC4 PASS） | 附加生产入口 | API 构建没有 queue 产物，原生 Node 导入失败 | 补构建入口，已开 round 2 |
| AGENT-02 | 2 | 2026-12-12 / T6 | PASS | — | — | AC1–AC6 全过，四档路由、20 请求峰值 4、跨 job 120 万预算、迟到成功/错误记账、真实公式/图片两次写回；独立全量 706 条、32 schema 一致 |
| AGENT-01 | 2 | 2026-12-12 / T6 | PASS | — | — | AC1–AC4 全过，真实并发重放与两种 kill 恢复、1s/2s 重试、必填 degrade 编译负例；原生 Node 实际消费四队列并持久化 usage/checkpoint/done |

| CI-FIX-01（排期外修复） | 1 | 2026-12-12 | PASS | — | — | Node/pnpm兼容、Node24 Actions、安装顺序与回归守卫4项全过；独立全量709条、schema/bench/478页解析门禁通过，远端待推送验证 |
| CI-FIX-01（排期外修复） | 2 | 2026-12-12 | PASS | — | — | [独立报告](CI-FIX-01-round2.md)：四项AC通过；隔离全部9个dist、两类变异、独立全量710条、32份schema、27组性能和478页解析通过；修复44fa967的[远端运行48972349179](https://github.com/gaoliuqing9178/ExamGraph/actions/runs/48972349179)三个job均success，远端697通过/13按既有环境门控跳过 |
| MEDIA-04 | 1 | 2026-12-13 / T10 | PASS | — | — | [独立报告](MEDIA-04-round1.md)：AC1–AC4 全过；五 kind 黑盒复验、锚定 8/10=0.8、例外词分母 4、violations 可回填；同基线 `pnpm verify` 746 条通过（13 跳过），2 条非阻塞口径疑问留待负责人 |
| WEB-01 | 1 | 2026-12-13 / T7 | PASS | — | — | [独立报告](WEB-01-round1.md)：AC1–AC3 全过；11 路由 0 控制台错误、断网 5 秒 `Last-Event-ID` 重连补发、mock 500 统一 toast 无未捕获异常；同基线全量检查通过 |
| TRACK-02 | 1 | 2026-12-14 / T5 | FAIL | AC5（附加检查：κ 命令幂等性 FAIL） | 59 条边中 39 条仅来自未仲裁的 Round 1（含 10 条无标注边）；Round 2 正例全部与 Round 1 节点对重叠 | 补齐边级标注/仲裁并修复 κ 归档复现后开 round 2 |
| TRACK-02 | 2 | 2026-12-14 / T5 | FAIL | AC3, AC5 | 映射评测样本仅 30 道 ExamQuestion（要求 ≥50）；Round 1 缺独立声明且 B 自述曾查看 Round 1 A 文件，46 条边依赖 Round 1 | 负责人裁决补 20 道 ExamQuestion + AC5 特批接受现状，修复后开 round 3 |
| TRACK-02 | 3 | 2026-12-14 / T5 | PASS | — | — | [独立报告](TRACK-02-round3.md)：AC1–AC5 全 PASS；8 章 178 页双格式等价、κ=0.890（排除 7 暴露对 33 对 κ=0.869）、ExamQuestion/映射样本 50 道不同题、59 边全可追溯；同基线 verify 与 32 schema 一致；Round 1 凭据缺口按负责人裁决记遗留 |
| ENGINE-11 | 1 | 2026-12-15 / T5 | PASS | — | — | [独立报告](ENGINE-11-round1.md)：AC1–AC3 全 PASS；跨 10 进程同种子输出哈希唯一、120 节点 40 次抽样 118.6–163.6 ms、4/5/35/36 边界三态正确、主金标 50 节点 27/13/10；同基线 `pnpm verify` 退出 0、32 schema 一致 |
| AGENT-03 | 1 | 2026-12-15 / T6 | PASS | — | — | [独立报告](AGENT-03-round1.md)：AC1–AC4 全 PASS；真实主金标 178 页 11 章产出 60 节点（30–80）、页幅+标题贪心配对后 `pnpm eval:f1` F1=0.8000（tp44/fp16/fn6）、60 节点 690 块引用全有效、notes-heavy 备注与正文分别影响抽取；同基线 `pnpm verify` 退出 0 |
| MEDIA-01 | 1 | 2026-12-15 / T10 | PASS | — | — | [独立报告](MEDIA-01-round1.md)：AC1–AC4 全 PASS；真实合成 mp3+逐字时间戳、200 汉字可解码覆盖无乱码、mock 500 切备标注 azure、400 ms `<break>` 段间停顿单列 800 ms；同基线 `pnpm verify` 退出 0、32 schema 一致 |
| AGENT-04 | 1 | 2026-12-15 / T6 | PASS | — | — | [独立报告](AGENT-04-round1.md)：AC1–AC4 全 PASS；真实 qwen3.8-flash 实跑 hard F1=0.6667（重跑 0.6897）≥0.65、55 边 why/evidence 缺失 0、跨章/章内 promptTokens 比 29.09%≤60%、主金标孤立集合诊断一致且孤立率 2%<15%；同基线 `pnpm verify` 退出 0、32 schema 一致；真实 LLM 波动为后续重跑观察项 |
| AGENT-05 | 1 | 2026-12-15 / T6 | PASS | — | — | [独立报告](AGENT-05-round1.md)：AC1–AC5 全 PASS；20 组含环+related 样本仅 hard∪soft Kahn 20/20 无环且 related 原 ID 可回查、soft 先于 hard 剪边、剪边降级 related 增量=剪边数并逐字追加说明、近重复双条件（标题距离≤2且相似度≥0.88 / 页幅 IoU>0.7）、空页同文档回退绑定并降置信度、无据待补不发布；同基线 `pnpm verify` 退出 0、32 schema 一致、30 新单测通过 |
| AGENT-06 | 1 | 2026-12-15 / T6 | PASS | — | — | [独立报告](AGENT-06-round1.md)：AC1–AC4 全 PASS；随机 50 题 share 和最大偏差 1.11e-16、真实 qwen3.8-flash 金标 50 题 Top-3=1.0（Top-1=0.98）、仅课件跳过且 overallConfidence=low/仅范围与仅作业仍对齐、范围肯定 A 保留且明确否定 B 排除；同基线 `pnpm verify` 退出 0、32 schema 一致 |
| AGENT-07 | 1 | 2026-12-15 / T6 | PASS | — | — | [独立报告](AGENT-07-round1.md)：AC1–AC4 全 PASS；S7 产出通过 schema 且权重和≈100、首调/中途熔断停调模型并用大纲兜底带 TOKEN_BUDGET_EXCEEDED 告警、无节点/全待补不发布；S12 仅清 tmp/jobs/<jobId>/ 并在清理后发唯一 done、缓存命中不计 Token/字符而重试全计；同基线 `pnpm verify` 退出 0、32 schema 一致 |
| API-01 | 1 | 2026-12-15 / T6 | PASS | — | — | [独立报告](API-01-round1.md)：AC1–AC6 全 PASS；SSE 断线游标仅补发后续事件且与 job_events 一致、真实 15 秒注释心跳不占序号、400/415/422/429 统一错误体与降级 202、8MB/200MB 精确边界、双账号 404 + 21 表 RLS + 限流配额 + 日志脱敏、quiz 投影/容差判分/状态恢复；同基线 `EXAMGRAPH_PG_TEST=1 pnpm verify` 退出 0、32 schema 一致 |
| API-03 | 1 | 2026-12-15 / T8 | PASS | — | — | [独立报告](API-03-round1.md)：AC1–AC4 全 PASS；dry-run 改边/显式状态+反馈/成环 400 均返回 dryRun 标记且 10 类存储快照哈希不变、同输入含新实例 4 次请求 Plan SHA-256 与落库 payload 一致、diagramQueue 为学习顺序去重子序列（跨日拆分 n2 仅入队一次）、每用户每课程保留最近 20 份且另一课程历史完整；同基线 `EXAMGRAPH_PG_TEST=1 pnpm verify` 退出 0（apps/api 94 测试）、32 schema 一致、31 变异全拦截 |

| WEB-02 | 1 | 2026-12-18 / T7 | PASS | — | — | [独立报告](WEB-02-round1.md)：AC1–AC4 全 PASS；真实 Chromium→Vite→Fastify→Postgres 2 PPTX+1 PDF 合并为 1 课程 3 文档、拒绝隐私告知零请求零入库/确认写 settings 且 `licenseAck:true`、`.ppt` toast 与错误区含「请另存为 .pptx」、200 MB 恰好受理/+1 字节拒绝（前端与 API 413 落盘 209715200 B 佐证）；同基线 `EXAMGRAPH_TEST_DATABASE_URL=... EXAMGRAPH_PG_TEST=1 pnpm verify` 退出 0（apps/api 99 测试）、32 schema 一致、14 变异全拦截 |
| WEB-04 | 1 | 2026-12-18 / T7 | PASS | — | — | [独立报告](WEB-04-round1.md)：AC1–AC3 全 PASS；预算 20/29 分钟提示且保存禁用、30 分钟通过；60/80/90 显示 `(0.70,5)`/`(0.85,0)`/`(0.92,0)`；保存 `{target:90,dailyBudget:[{date:'2026-12-22',minutes:45}],examDate:'2026-12-23',scopeText}` 落库真实 `api.user_study_state`，刷新后全部保持；同基线全量 verify 退出 0、32 schema 一致 |
| WEB-03 | 1 | 2026-12-18 / T7 | PASS | — | — | [独立报告](WEB-03-round1.md)：AC1–AC3 全 PASS；近重复节点预览按 ID 去重并在 done 后对齐最终 `GET graph`（`n1_dup` 去除）、清内存刷新从 seq 0 重放与保留页面 `Last-Event-ID` 断线续跑均恢复阶段/节点/游标、checkpoint/done 固定用量 412000/88000 与百分比 8.24%/44.00% 展示及重连不累加；同基线 `EXAMGRAPH_TEST_DATABASE_URL=... EXAMGRAPH_PG_TEST=1 pnpm verify` 退出 0（web 84 测试）、32 schema 一致、20 变异全拦截 |
| WEB-05 | 1 | 2026-12-18 / T7 | FAIL | AC1 | 三章 3/3/3 题与完整提交/ENGINE-08 写库通过，但缺少 `feature_list.json` AC1 evidence 要求的「人工计时记录」 | AC2/AC3 已 PASS；补非开发声明人真实人工计时记录后开 round 2（报告保留） |
| WEB-05 | 2 | 2026-12-18 / T7 | FAIL | AC1 | 机器部分与 AC2/AC3 全 PASS；人工计时记录各章耗时和 `43s+1m1s+1m1s=2m45s` 与总耗时/UI `3m45s` 矛盾 60s；环境未注明 mock 后端 | 声明人补正记录后拟开 round 3（[报告](WEB-05-round2.md)，历史保留） |
| WEB-05 | 2（负责人特批） | 2026-12-18 / T7 | PASS（负责人人工核验特批归档；round 2 报告判定 FAIL） | — | AC1 人工计时记录：声明人 GLQ(人工) 已将各章耗时更正为 `1m23s+1m10s+1m12s=3m45s`，与总耗时/UI 读数一致；负责人 2026-12-18 人工核验后授权 AC1 判 PASS 并归档，未改源码/断言 | 已归档；保留 round 1/2 FAIL 报告与历史判定 |
| WEB-06 | 1 | 2026-12-21 / T8 | PASS | — | — | [独立报告](WEB-06-round1.md)：AC1–AC4 全 PASS；不可达告警与「增加每日时长 60→90」「降低目标分 80→60」真实写入并重算、4 卡徽章与 `modes[0]` 不一致数 0、真实 Fastify+Postgres 下完成写入与重算 128 ms（横幅 125 ms）且锁定项/新旧任务/横幅数值一致、音频 pending/none 灰点提示与 `/c/:id/learn/:nodeId` 路由正确；同基线 `EXAMGRAPH_TEST_DATABASE_URL=... EXAMGRAPH_PG_TEST=1 pnpm verify` 退出 0、32 schema 一致、公开契约/密钥/边界全 PASS |
| AGENT-08 | 1 | 2026-12-21 / T8 | FAIL | AC6 | 普通上传课程 `concept` 节点文本含 `2026/12/21`、`1/2` 时被裸正则 `/\/(\d{1,2})\b/u` 误判为 IPv4 前缀，生成非来源语义的 `/12` `template_generated` 题并短路 AI/L0 | AC1–AC5 已 PASS；AC6 按报告方案 A 加 CIDR 语境模式与 `nodeType` 守卫并补回归用例后开 round 2（[报告](AGENT-08-round1.md)，历史保留） |
| AGENT-08 | 2 | 2026-12-21 / T8 | PASS | — | — | [独立报告](AGENT-08-round2.md)：AC1–AC6 全 PASS；主金标 50 节点真实模型独立重算 `meanSourceCoverage=0.8357≥0.75`（分布 7/7/7/29）、251 段缺失合法 evidence 0、Markdown 清洗与数学术语保留、模型不可用/超预算降级原文大纲可回查、定向重写达标段零 diff、S9 四例/verify 不泄露/批量每节点 ≥1 题/L0 开放自检单列/日期分数误触发回归 `templateFalsePositiveFree=true`；同基线 `EXAMGRAPH_TEST_DATABASE_URL=... EXAMGRAPH_PG_TEST=1 pnpm verify` 退出 0（agent 129 测试）、32 schema 一致、公开契约/密钥/边界全 PASS |
| MEDIA-02 | 1 | 2026-12-21 / T10 | FAIL | AC2 | 缺少 speech 的例题公式存在 8 类误读（`->`、`<-`、`!=`、标识符连字符、`/25`、`TCP/443`、`\text{min\_bandwidth}` 等） | AC1/AC3/AC4/AC5 已 PASS；按报告方案 A 补 ASCII 运算符、连字符/斜杠/转义下划线语境规则与回归用例后开 round 2（[报告](MEDIA-02-round1.md)，历史保留） |
| MEDIA-02 | 2 | 2026-12-21 / T10 | FAIL | AC2 | round 1 的 8 条已修复；真实讲义仍有 4 类/6 处误读：`dst_MAC`/`IP_dst`/`RESV_merged` 被拆成单字符下标、`01-00-5E-0...` 连字符被读成减号 | AC1/AC3/AC4/AC5 与批次附加检查已 PASS；补标识符下划线词分隔、截断 MAC 连字符与范围/十六进制规则并补回归后开 round 3（[报告](MEDIA-02-round2.md)，历史保留） |
| MEDIA-02 | 3 | 2026-12-21 / T10 | PASS | — | — | [独立报告](MEDIA-02-round3.md)：AC1–AC5 全 PASS；20 份实际讲义 + 20 份 Markdown 变体违例 0、带 speech 公式 18/18、102 条例题公式反斜杠命令 0、10/10 LaTeX 对照与 16/16 期望口语逐项一致、round 1/2 的 12 条误读用例全部修复、10 份预算误差 max 1.0886% <10%、两次生成 SHA-256 相同、备注隔离与 `DocBlock.speech` 生效；同基线 `EXAMGRAPH_TEST_DATABASE_URL=... EXAMGRAPH_PG_TEST=1 pnpm verify` 退出 0（media 44 测试）、32 schema 一致、公开契约/密钥/边界全 PASS |
| WEB-14 | 1 | 2026-12-21 / T11 | PASS | — | — | [独立报告](WEB-14-round1.md)：AC1–AC3 全 PASS；dry-run 预览与确认实际一致（`+5 分钟 / 路由表（-5 分）/ 分差 10 分 / 分变化 0 分`），持久化 `forcedInclude` 正确；取消纳入仅 1 次 dry-run、0 次 `/plan`/`/state` 写请求且 state 深比较不变；3 条暂缓项原因标签齐全、依据/置信度/风险非空、缺失数 0；同基线 `EXAMGRAPH_TEST_DATABASE_URL=... EXAMGRAPH_PG_TEST=1 pnpm verify` 退出 0、32 schema 一致、公开契约/密钥/边界全 PASS |
| WEB-10 | 1 | 2026-12-21 / T9 | FAIL | AC2 | 纯函数高亮 3/3 一致；金标 50 节点页面在异步 ELK 布局落地后视口未重算，仅 32/50 节点可见，`n-router`/`n-arp` 越出画布不可点击 | AC1/AC3 与批次附加检查已 PASS；异步布局后按未交互状态 `fitView` 并降低 min-zoom 至 0.02、补金标 50 节点回归 e2e 后开 round 2（[报告](WEB-10-round1.md)，历史保留） |
| WEB-10 | 2 | 2026-12-21 / T9 | PASS | — | — | [独立报告](WEB-10-round2.md)：AC1–AC3 全 PASS；80 节点 3 次加载墙钟 491/436/444 ms、`data-render-ms` 26/25/25 ms 且 80/80 可见；金标 50 节点 50/50 可见并真实点击 `n-router`/`n-distance-vector`/`n-arp`，高亮集合与独立 BFS 3/3 相等；章级/节级切换、下钻与清除聚焦往返后选中态与高亮不丢失；同基线 `EXAMGRAPH_TEST_DATABASE_URL=... EXAMGRAPH_PG_TEST=1 pnpm verify` 退出 0、32 schema 一致、公开契约/密钥/边界全 PASS |
| API-02 | 1 | 2026-12-21 / T8 | PASS | — | — | [独立报告](API-02-round1.md)：AC1–AC3 全 PASS；真实 `qwen3.8-flash` + 主金标 + 真实 Postgres 三次实跑均达成首屏 ≤15s 与首批 5 节点 ≤60s（干净 HTTP 200 轮次首屏 `14,265 ms`、前 3 全就绪 `34,240 ms`、前 5 全就绪 `51,025 ms`，5/5 `verified`、`failedCount=0`；非阻塞观察：余量仅 `735 ms`，且开发方单次实测首屏曾达 `21,989 ms`），非阻塞 `202`/就绪 `200`/跨课并发读 `27 ms`/跨账号 `404`，5 路并发重写去重仅 1 个 `jobId` 与 1 次生成、失败保留旧版可重试、取消不覆盖、脱敏与配额 `422`；同基线 `EXAMGRAPH_TEST_DATABASE_URL=... EXAMGRAPH_PG_TEST=1 pnpm verify` 与 `schema:check` 退出 0、ADR-3 88 文件 0 违规、密钥扫描 0 命中 |
| WEB-11 | 1 | 2026-12-21 / T9 | PASS | — | — | [独立报告](WEB-11-round1.md)：AC1–AC3 全 PASS；真实 Fastify+Postgres+Chromium 与 mock e2e 双路径实测：新增成环 `C→A`/自环 `A→A`/反向成环均被 `dry-run` 拒绝不落库，Toast 与内联告警含完整环路径 `A→B→C→A`（mock `b→a→c→e→b`）；完整模式四种已有边操作 + 新增先修边 + 删除新增边持久化回读与 `buildEffectiveGraph` 重算一致、刷新保持、基线冲突检查生效；6 次编辑 `data-replan-ms` `32–44 ms`、墙钟 `76–123 ms` ≪1s；全量 24 条 Playwright e2e 与同基线 `pnpm verify`/`schema:check` 退出 0 |
| WEB-07 | 1 | 2026-12-21 / T9 | FAIL | AC3（及真实栈附加检查） | 滚动后 250ms 内切换节点，`scrollSaveTimer` 延迟回调惰性读取响应式 refs 串写 `scrollY: 320` 至未滚动目标节点；另检出跨会话 `misunderstood` 全量替换删旧行与默认 `60/min` 限流触发 429 | AC1/AC2/AC4 PASS；按 [报告](WEB-07-round1.md) §五修复定时器/缓存/`.scroll-area`/设置保留，并报审 `misunderstood` 跨会话契约方案后开 round 2 |
| WEB-07 | 2 | 2026-12-22 / T9 | PASS | — | — | [独立报告](WEB-07-round2.md)：AC1–AC4 全 PASS；round 1 缺陷全部闭环（双向 `<250ms` 快速导航零串写、`addMisunderstood` 跨会话叠加去重/`dry-run` 零写入/旧语义兼容、默认 `60/min` 限流下 8 节点+8 次切 tab `49/60` 与 10 节点无切 tab `51/60` 及 8 节点冷加载 `48/60` 均 0 次 429、`.scroll-area` `position: relative` 精确对齐、`acknowledgePrivacy()` 保留 `aiExplainEnabled` 且 AI 关闭被动查看不覆盖原 `diagram`）；同基线 `EXAMGRAPH_TEST_DATABASE_URL=... EXAMGRAPH_PG_TEST=1 pnpm verify`、`schema:check`（32/32）与 28 条 mock e2e 退出 0；非阻塞 P2 观察：`navigateNode` 与 `watch` 重复 `POST /state` 在 10 节点+10 次切 tab 压力下触发 1 次非阻断 `GET /quiz` 429，建议 WEB-12/13 前按报告 §五收口并改节点级 404 媒体缓存 |
| WEB-08 | 1 | 2026-12-22 / T9 | FAIL | 批次附加检查 `pnpm verify` | AC1–AC4 及全部额外核验 PASS（50 份金标 120/120 公式零报错渲染、P2 去重回归 `55/60` 零 429）；但同批 `EXAMGRAPH_PG_TEST=1 pnpm verify` 在 `apps/api/src/api02.integration.test.ts:573:24` 触发 `Unhandled Rejection: LLM_TEMP_FAILURE`（`VERIFY_EXIT=1`） | 按 [报告](WEB-08-round1.md) §五修复 `api02.integration.test.ts` 同步竞态（并顺手统一 `Learn.vue` 低覆盖 tab 角标），重跑全量 `pnpm verify` 后开 round 2 |
| WEB-09 | 1 | 2026-12-22 / T9 | FAIL | 批次附加检查 `pnpm verify` | AC1–AC3 及全部额外核验 PASS（三题型 6 次判分、请求体仅 `itemId+answer`、`0.62`/`0.95` 保留 `done`、自检失败移出 `done` 与 `addSelfcheckFailed`）；被同批 `api02.integration.test.ts:573:24` `Unhandled Rejection` 阻断 | 随 `WEB-08` 修复 `api02.integration.test.ts` 竞态（并顺手修正 `PracticeView.vue` `!isDone` 汇总文案），重跑全量 `pnpm verify` 后开 round 2 |
| WEB-08 | 2 | 2026-12-22 / T9 | PASS | — | — | [独立报告](WEB-08-round2.md)：AC1–AC4 全 PASS（长尾段 8/8 精确高亮跟随、50 份主金标 120/120 公式 `.katex` 零报错且禁用 `trust`、没懂反馈 `penalty 0→0.25`/`confusion` 截顶 `1`、`degraded` 与 `verified` 低覆盖 `0.45`/`0.59` 均显 `讲义精简版` 与 `以原页为准` 横幅、`0.60` 恢复正常、`Last-Modified`/缺失回退/术语表/定位原文全过）；round 1 阻塞项 `api02` 竞态已闭环（`VERIFY_EXIT=0`、`UNHANDLED_HITS=0`、连跑 5 次全 `0`），`schema:check` 32/32、build、`test:e2e` 31/31、密钥扫描 0 命中、ADR-3 88 文件 0 违规、`WEB-07` P2 去重回归 `55<60`/`count429=0`/`maxPostStatePerNav=1` |
| WEB-09 | 2 | 2026-12-22 / T9 | PASS | — | — | [独立报告](WEB-09-round2.md)：AC1–AC3 全 PASS（单选/判断/数值容差 `0.5` 各对错 6 次 HTTP 200 准确含解析、抓包 `/grade` 严格 `["answer","itemId"]` 且 `/quiz` 零泄露、`2/3` `0.6→0.62` 与 `3/3` `0.98→0.95` 保留 `done` 并落库 `practice` 事件、`!isDone` 组 `0/3` `0.6→0.42` 显 `不改变完成状态`、`trustTier`/L0 开放自检不判分/跳过/失败移出 `done` 与 `addSelfcheckFailed` 保留旧行/`dry-run` 零写入/`400` 校验全过）；同批 `VERIFY_EXIT=0` 等引用 `WEB-08-round2.md` §七 |
| WEB-15 | 1 | 2026-12-22 / T11 | PASS | — | — | [独立报告](WEB-15-round1.md)：AC1–AC4 全 PASS（真实 Docker 栈 8 门课件覆盖、40 处抽检自动 37/40=92.5% 且人工复核 3 例公式/短词误报截图后视觉 40/40=100%、`1440→900` 缩放归一化零偏移 + `0/90/180/270°` 旋转 + DPR=2、失配/真实扫描件 `data-structures`/无渲染件/`unknown` 页映射/重复词/历史残留 `bbox` 备注禁框全过、`minutes` 调参 `35 ms`/墙钟 `115 ms` 持久化重算、D2-4 TTL=300s `variant=render` 与跨账号 404 隔离）；同基线 `EXAMGRAPH_PG_TEST=1 pnpm verify`、`schema:check`（32/32）、`web build`、`test:e2e`（33 passed）全退出 0，ADR-3 88 文件 0 违规，`engines.node` 维持 `>=22.12.0 <23.0.0` |
| GATE-02 | 1 | 2026-12-22 / T9 | FAIL | AC1,AC2,AC3 | 缺真实人工走查凭据；默认 `60/min` 下 17 节点主线触发 107 次 429（10/17 违例且静默吞错）；`Plan.vue` 漏写 `nodeStates`、`Learn.vue` 硬编码 `p:0.9`；另见 `Graph.vue` `.node-title` 压至 3px | 补齐人工走查、修 `computeCompleteMastery`/限流与错误 UX/画布高度后开 round 2（[报告](GATE-02-round1.md)，历史保留） |
| GATE-02 | 2 | 2026-12-22 / T9 | FAIL | AC1,AC2 | 旧人工凭据 GLQ 2026-12-22 记录练习/自检阻塞且仅完成 1 节点；关抽屉抛 `Worker was terminated` + 900px 裁切；默认 `60/min` 下 24 节点 91 次触发 31 次 429（8/24 违例） | 获批 Option A 最小只读批量接口、修 `?selfcheck=1` 与中栏裁切、补齐修复后人工复走后开 round 3（[报告](GATE-02-round2.md)，历史保留） |
| AGENT-08 | 3 | 2026-12-22 / T8 | FAIL | AC4 | `buildDegradedOutlineUnits` 强制 flush 产出单字/双字碎段（嘈杂页 `"C"`/`"D"`；主金标 `n-ecmp` `[514,307,2,649]`） | 移除强制 flush 并增补 `<20` 字符短组后开 round 4（[报告](AGENT-08-round3.md)，历史保留） |
| GATE-02 | 3 | 2026-12-23 / T9 | FAIL | AC1 | 人工复走凭据 GLQ 2026-12-23 合规有效、900px 裁切已修、AC2（默认 `60/min` 24 节点 39 请求 `0×429`）/AC3/AC4 全 PASS；仅剩 `EvidenceDrawer.vue` 关抽屉强杀 worker 触发线程内 `Worker was terminated`（AC1 连续 3 轮 FAIL 已升级评估） | 改为关抽屉仅取消渲染与 `ResizeObserver` 定时器、复用 doc/worker 并仅在切 URL 或卸载时销毁后开 round 4（[报告](GATE-02-round3.md)，历史保留） |
| AGENT-08 | 4 | 2026-12-23 / T8 | PASS | — | — | [独立报告](AGENT-08-round4.md)：AC1–AC6 全 PASS（50/50 含中文、`meanSourceCoverage=0.8937`、`gold-report.json` 0.8927 时间差留痕、237 段零缺证据、60 公式 KaTeX 零失败、对抗嘈杂页 `[401,788,146]`、50 节点真实 PPTX 降级 `totalRealShort=0`、`n-ecmp` `[514,254,732]`、`s9-quiz.ts` 未改动；附非阻断 P2 恰好 3 块分支观察）；引用 `GATE-02-round3.md` §七全量检查 |
| GATE-02 | 4 | 2026-12-23 / T9 | PASS | — | — | [独立报告](GATE-02-round4.md)：AC1 及 `EvidenceDrawer`/`WEB-15` 回归实测 PASS（人工复走凭据 `GLQ 2026-12-23` 有效且旧记录 SHA-256 保留、3 节点 DB `p=0.85`/`done`、900px 无裁切、`?selfcheck=1` 直达、23 档开关扫/5+5 必中渲染中关闭与卸载/18 次冷卸载与关闭即卸载/3 份真实 PDF 切换与慢载卸载全 `pageErrors: []`、`1440→900` 比例偏移 `0`、`EvidenceDrawer.test.ts` 5/5、`web15.spec.ts` ok 32/33），AC2–AC4 沿用 `GATE-02-round3.md` 同基线 PASS，正常档无 §11.2 裁剪；同基线 `EXAMGRAPH_PG_TEST=1 pnpm verify`（1129 passed / 6 skipped）、`schema:check`（32/32）、`web build`、`test:e2e`（33/33）、ADR-3 88 文件 0 违规、密钥扫描真实命中 0 |
| MEDIA-03 | 1 | 2026-12-24 / T10 | FAIL | AC2 | 缺少 `qa_template.md §3.5` 要求的 3 段人工听测逐句偏移记录与声明人原文（`data/reports/` 无对应文件） | [独立报告](MEDIA-03-round1.md)：AC1/AC3/AC4/AC5 及全量附加检查 PASS（`VERIFY_EXIT=0`、`1148 passed / 6 skipped`、`schema:check` 32/32、`media`/`api` 构建、ADR-3 88/0、密钥命中 0）；已合成 3 段真实 Ark 样本至 `.tmp/workflow/media03/`，待真人完成听测存档后开 round 2 |
| API-04 | 1 | 2026-12-24 / T11 | FAIL | AC2 | 遗留仅含 `public.audio_assets`（`audio/<hash>.mp3`、无 `api.audio_blobs`）的课程硬删后残留物理对象且 `allClear: false`；`purgeDueDeletions` 未接入生产调度 | [独立报告](API-04-round1.md)：AC1/AC3 PASS；按 §五修复两项 P1（+ `tts.ts` 单事务锁竞态与两处 P3）后开 round 2 |
| API-04 | 2 | 2026-12-24 / T11 | FAIL | AC2 | 非默认 `audio/` 键的 `public.audio_assets` 记录在首次 GC 故障后重试永久遗留物理对象且误报 `allClear: true, objects: 0` | [独立报告](API-04-round2.md)：round 1 两项原场景、AC1/AC3 均 PASS；持久化 `candidate_audio_keys` 并接入 GC 重试与残留核验（+ `tts.ts` 锁内软删复核与回滚清理、`stopDeletionSweep` 等待）后开 round 3；注：本轮清理误清本地 SILO `examgraph` bucket 历史 `parse08-evidence*` 对象 |
| API-04 | 3 | 2026-12-24 / T11 | PASS | — | — | [独立报告](API-04-round3.md)：AC1–AC3 全 PASS（非默认遗留键失败重试无假阴性且归零、共享引用/内置调度器/注销/在途 SSE 断开全过、`VERIFY_EXIT=0` `1152 passed / 6 skipped`、`DB_TEST_EXIT=0` 44/44、`schema:check` 32/32、`tts.ts` 软删竞态双窗口探针 PASS）；待 `MEDIA-03` round 2 完成后整批提交 |
| MEDIA-03 | 2 | 2026-12-25 / T10 | FAIL | AC2 | `data/reports/media03-human-listening-2026-12-25.md` 声明与列头写「句级起始时间 / `实听 startMs`」，但 41/41 行实测与误差计算对象均为句末 `endMs`（`max 210ms < 300ms`），缺一致的声明/表头或 `startMs` 实听记录 | [独立报告](MEDIA-03-round2.md)：AC1/AC3/AC4/AC5 及全量门禁 PASS（`VERIFY_EXIT=0`、`1152 passed / 6 skipped`、`SCHEMA_EXIT=0` 32/32、`BF_EXIT=0`、密钥 0 命中）；请负责人更正人工记录表头/声明（并裁决是否按句末 `endMs` 口径接受 AC2）或补 `startMs` 实测后开 round 3 |
| MEDIA-03 | 2（负责人特批） | 2026-12-25 / T10 | PASS（负责人特批方案 B 归档；round 2 报告判定 FAIL） | — | AC2 人工听测凭据：`data/reports/media03-human-listening-2026-12-25.md`（SHA-256 `c6e2e236...`）原件保留未改动，勘误见 `docs/handoff.md` §十一（原表头/声明「起始时间 / `实听 startMs`」实为句末 `endMs` 41/41 核验 ≤210ms，`SHA-256 hash=` 实为缓存 `contentHash`）；负责人 2026-12-25 书面特批采纳方案 B（41/41 `endMs` 人工核验 ≤210ms + round 2 独立声学诊断 `startMs` `[-70,+270]ms`）闭环 AC2 | 已归档；保留 round 1/2 FAIL 报告与历史判定 |
| WEB-12 | 1 | 2026-12-25 / T10 | FAIL | AC5 | 暂停拖动进度条至 95%（0ms 实际播放）即误触发 `heard` 徽章并上报 `audio_end`；另检出 `AbortError` 误报自动播放受阻且 `handleAudioPlaying` 未清 `mediaError` | [独立报告](WEB-12-round1.md)：AC1–AC4 PASS；按 §五改为基于 `el.played` 合并区间、忽略 `AbortError` 并在 `playing` 清零 `mediaError` 后开 round 2 |
| WEB-16 | 1 | 2026-12-25 / T11 | PASS | — | — | [独立报告](WEB-16-round1.md)：AC1–AC2 及附带边界全 PASS（关闭 AI 讲解仅剩 `原页`/`练习`、真栈临时迁移库 + 共享音频双课完成二次确认删除→`/`→双入口核验 `purged`/22 项残留全 `0`/保留共享音频 `1` 且仍 HTTP `200`、ZIP 导出 `1,500,446` B / 62 文件、`docs/privacy.md` D6 与火山音色/Azure 延后边界全过；6 张截图存 `.tmp/workflow/qa-r1/screenshots/`）；附 5 项非阻塞 P3 观察 |
| WEB-12 | 2 | 2026-12-25 / T10 | PASS | — | — | [独立报告](WEB-12-round2.md)：AC1–AC5 全 PASS（真实 61.392s 方舟 MP3 32.56s 7 次切换 `+6`–`+205 ms` 且 40ms 采样最大 `158 ms`、5 句点击 `+10`–`+50 ms`、快速暂停/切句零 `role="alert"`、倍速零新请求且 `preservesPitch=true`、axe 两态 `0` 违规且 11 组对比度 `6.7:1`–`17.85:1`、热起播 `1/25 ms`、本地冷 D7 首片 `429 ms`、暂停拖 95% 与末尾短播 `1492 ms` 均 `0` 误报、真实播至 `90.44%` 报 `1` 次 `audio_end` 且 `p` 维持 `0.4`、节点级 404 缓存隔离与清除通过）；附非阻塞 P3（`loadedSourceKind` 赋值顺序致跨浏览器 `carriedPlayedIntervals` 死代码）与线上方舟冷合成 `<3s` 口径观察 |
| AGENT-09 | 1 | 2026-12-25 / T10 | FAIL | AC4 | `n-dns.svg` 前向跨层边 `n3→n5` 标签「成功」完全遮挡中间节点 `n4` 文本 `DNS`（`40×20px`），且「成功」/「失败」药丸重叠 `29.5×5.4px` | [独立报告](AGENT-09-round1.md)：AC1（45/50=90%）/AC2（0/50=0%）/AC3/AC5 与全量门禁 PASS；补前向跨层绕行、边标签碰撞避让及 P3 菱形留白/词边界换行/自环锚点后开 round 2 |
| AGENT-09 | 2 | 2026-12-25 / T10 | FAIL | AC4 | `n-dns.svg` 已修复；新引入 P2 绕行回归：`n-rip.svg` `n1→n6` 因同列更宽菱形 `n2` 误触发绕行并穿过 `n3`（`update 30秒`）左上角（27/201 点，0 点触文字） | [独立报告](AGENT-09-round2.md)：AC1/AC2/AC3/AC5 与全量门禁 PASS；补 `sameCol` 排除同列兄弟、`maxBottomInHorizontalSpan` 全局避让、`n-rip` 曲线回归测试并重导同步字节后开 round 3 |
| AGENT-09 | 3 | 2026-12-25 / T10 | PASS | — | — | [独立报告](AGENT-09-round3.md)：AC1–AC5 与全量门禁全 PASS（主金标 `45/50=90%` 一次通过、`0/50=0%` 降级、真 Postgres 并发去重 1 job/1 生成与 L2 变体 `seq=1/2` 第 4 张 `422`、Playwright 52/52 独立 SVG 零重叠/零裁切/201 点曲线零穿框、`diagrams.json` 重渲染与 `gold-report.json` `svgBytes` 0 差异、50/50 真实 PPTX 证据/I9 0 违例、`VERIFY_EXIT=0`、`schema:check` 32/32、ADR-3 88/0、密钥扫描 0 命中）；另登记 4 项极端合成图非阻断启发式限制与 5 条既有规格疑问 |
| WEB-13 | 1 | 2026-12-25 / T10 | FAIL | 额外核查（拖拽平移、跨课程缓存隔离） | `DiagramView.vue:210` `closest('[data-node-id]')` 命中祖先导致背景拖拽平移 100% 失效（P1）；`stores/diagram.ts` 仅按 `nodeId` 建键致跨课程串图（P2） | [独立报告](WEB-13-round1.md)：AC1–AC4 PASS；改 `closest('.diagram-node')`、`${courseId}::${nodeId}` 与自环 P3 偏移修正后开 round 2 |
| GATE-01 | 1 | 2026-12-25 / T7 | FAIL | AC1,AC2 | `server.ts` 未接线 `jobRunner` 且未走真实浏览器/SSE；端到端 `hard` 边 F1=`0.2750`（诱导子图 `0.4000`）远低于 `0.65` | [独立报告](GATE-01-round1.md)：AC3 PASS；负责人已裁决 AC2 维持端到端 S1–S7 `hard` 边 F1 ≥ `0.65`、S7 保持 `running` / S12 唯一 `done`、T7 抽样 3×3=9 客观题，待 S2→S3→S4 达标后开 round 2 |
| WEB-13 | 2 | 2026-12-26 / T10 | PASS | — | — | [独立报告](WEB-13-round2.md)：AC1–AC4、round 1 两项缺陷（P1 背景拖拽平移与按住节点零平移、P2 跨课程 `${courseId}::${nodeId}` 隔离）与全部交互回归（缩放/`fit`/悬浮/高亮/SVG 导出/L2 3/3 禁用/D9-4「锚定不适用」/查看依据）全 PASS；`n-dns` 坐标误差 `0.012px`、导出 PNG `1248×600`（2x）与 `1742×700` 目视锐利；P3 `fitToViewport` 自环图居中单独留痕；同基线 `VERIFY_EXIT=0`、`schema:check` 32/32、双端 build、`test:e2e` 39/39、ADR-3 88/0、密钥扫描 0 命中 |

## 说明

- MEDIA-03 round 1/2（`qa_reports/MEDIA-03-round1.md`、`MEDIA-03-round2.md`）独立验收 AC1/AC3/AC4/AC5 与全量门禁均 PASS，仅 AC2 先后因缺人工听测记录、声明/表头写「句级起始时间 / `实听 startMs`」而 41/41 行实测为句末 `endMs`（`max 210ms < 300ms`）判 FAIL；2026-12-25 负责人明确特批采纳方案 B 闭环 AC2 归档（保留原件 `data/reports/media03-human-listening-2026-12-25.md` 字节不动以维持 round 2 锁定的 SHA-256，勘误与特批依据记于 `docs/handoff.md` §十一；同时保留 round 1/2 FAIL 报告与历史判定）。
- WEB-12 round 1（`qa_reports/WEB-12-round1.md`）AC1–AC4 PASS、AC5 因暂停拖动 95% 误触发 `audio_end` 与 `AbortError`/滞留 `mediaError` 判 FAIL；修复为 `el.played` 合并区间、忽略 `AbortError`、在 `playing` 清零 `mediaError` 并清理 `（§8.3）` 与播放期自动滚动后，round 2（`qa_reports/WEB-12-round2.md`）AC1–AC5 与全量门禁（重跑退出码 `0`）全 PASS 归档。WEB-16 round 1（`qa_reports/WEB-16-round1.md`）AC1–AC2 与附带边界全 PASS 归档。
- AGENT-09 round 1（`qa_reports/AGENT-09-round1.md`）因 `n-dns.svg` 跨层边标签遮挡 `DNS` 与互撞判 FAIL，round 2（`qa_reports/AGENT-09-round2.md`）修复 `n-dns.svg` 后因 `n-rip.svg` 同列宽节点误触发绕行穿透 `n3` 矩形判 FAIL；补充 `sameCol` 排除、`maxBottomInHorizontalSpan` 与 `n-rip` 曲线回归测试并重导同步字节后，round 3（`qa_reports/AGENT-09-round3.md`）AC1–AC5 与全量门禁（退出码 `0`）全 PASS 归档（保留 round 1/2 FAIL 报告）。
- WEB-13 round 1（`qa_reports/WEB-13-round1.md`）AC1–AC4 PASS，但额外核查暴露背景拖拽平移失效（P1）与跨课程同 `nodeId` 缓存串图（P2）判 FAIL；修复后 round 2（`qa_reports/WEB-13-round2.md`）独立复验 AC1–AC4、两项缺陷、其余交互回归及全量门禁（`VERIFY_EXIT=0`、`test:e2e` 39/39）全 PASS 归档（`fitToViewport` P3 观察项单独留痕）。GATE-01 round 1（`qa_reports/GATE-01-round1.md`）AC3 PASS、AC1/AC2 FAIL，按负责人裁决先归档 `WEB-13`，随后继续 S2→S3→S4 端到端攻关（维持 `hard` 边 F1 ≥ `0.65` 门槛）。
- API-04 round 1/2（`qa_reports/API-04-round1.md`、`API-04-round2.md`）因遗留 `public.audio_assets` GC 与非默认 `audio/` 键失败重试遗留判 FAIL；持久化 `candidate_audio_keys`、接入 `startDeletionSweepScheduler` 并加固 `tts.ts` 锁内软删复核与回滚清理后，round 3（`qa_reports/API-04-round3.md`）独立验收 AC1–AC3 与全量门禁（`VERIFY_EXIT=0`、`DB_TEST_EXIT=0` 44/44、`schema:check` 32/32）全 PASS 归档。

- WEB-05 round 1/2 独立验收均因人工计时证据判 AC1 FAIL（AC2/AC3 及批次附加检查 PASS）；round 2 后声明人将各章耗时更正为 `1m23s/1m10s/1m12s`（合计 3m45s，与总耗时 `3m45s`、UI `3:45` 一致），负责人 2026-12-18 人工核验记录后特批 AC1 PASS 归档，保留失败报告与历史判定，详见 `data/reports/web05-human-trial-2026-12-18.md` 与 `docs/handoff.md` §十一。

- DB-01 是第一个走完「子代理独立验收」流程的 feature（`AGENTS.md` §3.5）。
- `INFRA-01` / `INFRA-02` 的结论最初来自开发 Agent 自查；2026-12-10 补派独立子代理，round 1 均 BLOCKED（lint 被仓内 worktree 阻断 / Docker daemon 不可用），round 2 两项全项 PASS 并归档（`qa_reports/INFRA-01-round2.md`、`INFRA-02-round2.md`）。`SCHEMA-01` 原 round 1 为开发自评，已于 2026-12-09 由独立子代理完成 round 2 复验并全项 PASS（见 `qa_reports/SCHEMA-01-round2.md`）。
- DB-01 round 1 的规格疑问见 `qa_reports/DB-01-round1.md` §八；其中 `Plan.sprint` 已由负责人裁决（保持 `string[]`），
  分区滚动创建、`check:strict --negative` 接入 `verify` 两项遗留均已于 2026-12-08（`52c71c8`）落地。
- TRACK-01 round 1 按当时的 4 条 AC 判定（AC1 FAIL / AC2 PASS / AC3 PASS / AC4 FAIL）。round 1 之后负责人裁决
  把原 AC4 拆成 AC4（标注规范完备，机器可判）+ AC5（κ ≥ 0.70，需独立凭据），并新增 `qa_template.md` §3.5
  「需要人工凭据的 AC」的判定口径；**round 2 起按 5 条 AC 判定**。
- TRACK-01 round 2（`qa_reports/TRACK-01-round2.md`）AC1–AC5 全 PASS。验收方在 §八 提出两项需负责人裁决的残余风险，
  裁决结果：**AC5 凭据强度「接受现状」**（声明由负责人本人给出，按 §3.5 口径成立；结构性缺陷「A 的结果在 B 标注前已存在于
  同一工作区」记为遗留）；**§9.4 形态偏离「接受并记入偏差」**（6/8 为 PDF，其中微观/生理为 1904/1897 年英文公有领域专著）。
- PARSE-02 round 1（`qa_reports/PARSE-02-round1.md`）AC1–AC3 全 PASS，验收方指出「rels 文件顺序」这一错误实现
  在原夹具下不会被挡住（合成夹具的 rels 与 `sldIdLst` 同序）。补 2 条 rels 乱序守卫测试后，round 2
  （`qa_reports/PARSE-02-round2.md`）在同一批 AC 上全量复验仍全 PASS。
- PARSE-02 两轮共同提出、并已于 round 2 后按负责人裁决修订的规格疑问（见下条）：`examgraph.md` §5.3 第 3 步与 `feature_list.json` 的 PARSE-02 summary
  字面写「按 `ppt/_rels/presentation.xml.rels` 的顺序取 slideN」，但实测 144 页真实课件的 rels 文件顺序与 `sldIdLst`
  在 144/144 个位置都不同，按字面实现会整体打乱页序、违反 AC1。实现取 `sldIdLst` + rels 的 rId→Target 映射。
  非阻塞遗留：`p:sld/@show` 只认 `"0"` 不认 `"false"`（规格字面只写 `show="0"`）；`isHiddenSlide` 整页解析，
  144 页约 600 ms。
- **round 3 未执行（负责人特批）**：round 2 之后本批仅修订措辞 —— `examgraph.md` §5.3 第 3 步与
  `feature_list.json` 的 PARSE-02 summary/tasks（按负责人裁决），以及 `src/pptx/order.ts` 与
  `src/__tests__/pptx-order.test.ts` 各一处文件头注释；无行为变更。修订后 `pnpm verify` 退出码 0、
  docparse 51 条测试通过、包边界 0 违规。提交基线以 round 2 的验收结论为准。
- PARSE-03 AC1 的真值口径：独立 OOXML 枚举草稿（`scripts/parse03-truth.ts`）+ 负责人抽检确认
  （`data/fixtures/pptx/parse03-truth.json`、`parse03-truth-review.md`）。round 1 的 FAIL 仅因指标用例
  超时抖动，AC 实质指标在 round 1/2 均为 208 页、1478 单元、P/R=1.0000。
- 负责人裁决：关系图的结构化表达**不并入本批**，另立“页级图注”feature（整页渲染后交 VLM 生成页级关系描述，提案暂记于 `docs/handoff.md` §十一 PARSE-12）；
  PARSE-03/04 仍只交付文本/表格/图片块与备注。
- PARSE-06 round 2（`qa_reports/PARSE-06-round2.md`）与 PARSE-07 round 2（`qa_reports/PARSE-07-round2.md`）均于 2026-12-10 通过独立子代理全项 PASS 并归档；两项非阻塞规格/分工口径（桶内 x 升序 + 并查集视觉行合并；`CourseGraph.docs[].layoutMismatch` 写入归属 PARSE-08）已同步写入 `examgraph.md` 与 `docs/handoff.md`。
- ENGINE-01 round 1（`qa_reports/ENGINE-01-round1.md`）AC1–AC4 全 PASS：验收方用包公开导出编写独立黑盒脚本，验证五种编辑往返（哈希 `7bb2454cd4f81165`）、新增 C→A 返回 `["A","B","C","A"]`、低置信边 confirm 后成环、reverse 字段保留、哈希与缓存不复用旧结果；附加检查 `pnpm verify` 退出码 0。唯一非阻塞问题 task 6 的归属已由负责人裁决为 API-01/WEB-11（持久化层），`feature_list.json` 已同步措辞。
- `INFRA-01` / `INFRA-02` 已于 2026-12-10 补派独立子代理（round 1）：INFRA-01 三条 AC 均 PASS，但当时主仓 lint 被其他 agent 的仓内 `.worktrees/` 阻断，按模板判 BLOCKED；INFRA-02 因 Docker daemon 不可达判 BLOCKED。两者均需开 round 2 复验后才能归档为 PASS。
- `ENGINE-09`、`ENGINE-08`、`ENGINE-02` 已于 2026-12-11 由全新上下文独立子代理完成 round 1 整批黑盒验收并全项 PASS（`qa_reports/ENGINE-09-round1.md`、`ENGINE-08-round1.md`、`ENGINE-02-round1.md`）；共同基线 `pnpm verify`、`pnpm --filter @examgraph/engine build`、`pnpm schema:check` 与无密钥扫描均全绿。非阻断集成备忘已分别记录在对应报告 §八（不构成 FAIL）。
- PARSE-05 round 1（`qa_reports/PARSE-05-round1.md`）于 2026-12-10 全项 PASS：离散数学真实课件 41 个 `m:oMath` 100% 召回，Choice/Fallback、KaTeX 测试适配器渲染、speech 与超时回退全部通过；两项非阻塞疑问（测试期渲染适配器口径、离散数学上游版权）均获负责人终审通过。
- PARSE-10 round 1–3（`qa_reports/PARSE-10-round1.md` / `round2.md` / `round3.md`）AC1/AC2/AC4 连续 PASS、AC3 因缺 ≥10 幅独立解剖图与外部 vision 授权连续 BLOCKED；2026-12-11 经负责人裁决采纳方案 A（补 6 幅 Servier Medical Art CC BY 4.0 解剖图入 `manifest.captionSamples` 共 12 幅 + 显式授权使用 `DASHSCOPE_API_KEY` 调 DashScope 兼容端点在役模型 `qwen3-vl-plus`）并加固 `vlm.ts` 页内重复 `blockId` 上限 120 后，round 4（`qa_reports/PARSE-10-round4.md`）独立复验 AC1–AC4 与全量附加检查全项 PASS（本课组 6/6=100%、全体组 12/12=100%，语义核查 5/6=83.3% / 11/12=91.7%）。
- PARSE-08 round 1/2（`qa_reports/PARSE-08-round1.md`、`round2.md`）已于 2026-12-11 随 PR #2（`664aa1a`）归档，本次补录汇总表条目以与报告文件一致。
- PARSE-09 与 PARSE-11 round 1（`qa_reports/PARSE-09-round1.md`、`PARSE-11-round1.md`）由独立子代理检出 `hasDeliverableContent` 未排除 `block.kind === 'note'` 导致带演讲者备注的畸形页误判为 `usablePartial`、`failedCount=0`，进而令 `PARSE-11` 10% 门禁在 `microeconomics`（2/12 坏页）上失效；修复 `errors.ts`、同步加固 `pdf/parse.ts` 损坏打开包装与混合 PDF 提示及原生 PDF 定位分母后，派全新独立子代理完成 round 2 复验（`qa_reports/PARSE-09-round2.md`、`PARSE-11-round2.md`），两项 AC1–AC3 与共同基线附加检查（`pnpm verify` 572 条测试全绿、`pnpm schema:check` 32/32、密钥扫描 0 命中）全项 PASS 并归档。至此解析线 `PARSE-01..11` 全部收口。
- ENGINE-03/04/07/05 于 2026-12-11 在共同候选基线（dev HEAD `bea14a3` + 19 文件，SHA256 `c07b6d21e757f848f6ee2b7aec1bc24460a2d0200ace98463d28bef94b469dad`）由全新上下文子代理完成 round 1 独立验收，15 条 AC 全 PASS。全量 `pnpm verify` 637 条测试通过（引擎 184 条）、32 份 Schema 一致、公开入口及契约/密钥/ADR-3 检查通过。I5 按负责人已批准的诊断口径验收，500 对中有 2 对非豁免超限，固定三节点 Ê57→50（下降约 12.28%）的算法限制保留在 ENGINE-05 报告；其余六项强制不变量 500 组零违例。验收后仅同步进度、索引与日报，报告保留验收时的基线与原始输出。


## 流程维护（不计入产品清单）

| feature_id | 轮次 | 进展日期 | 判定 | 未过 AC | 阻塞点 | 下次动作 |
|---|---|---|---|---|---|---|
| WORKFLOW-01 | 1 | 2026-12-12 / 流程维护 | PASS | — | — | [独立报告](WORKFLOW-01-round1.md)：AC1–AC4 与附加检查通过。按需取上下文与局部预检；原产品进度、整批门禁和独立验收不变。 |
