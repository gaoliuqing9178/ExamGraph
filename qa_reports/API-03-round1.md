# 验收报告 · API-03

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | API-03 |
| feature_title | 计划接口：写用户状态、计算 Plan（含二次判定）、dry-run 预览。计划落库可回放。 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-15 / T8** |
| 报告生成时间 | 2026-12-15 17:01 |
| 代码基线 | dev HEAD `e2ffe66f70482c051c49311ea0bbba561e529a00` + 待提交变更：`M apps/api/src/server.ts, docs/handoff.md, packages/db/drizzle/meta/_journal.json`；未跟踪 `apps/api/src/routes/plans.ts, apps/api/src/api03.integration.test.ts, packages/db/drizzle/0002_api03.sql`（以 `git status --porcelain` 实测为准） |
| 验收方 | qa-api03-r1（独立验收子代理） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | dry-run 返回 `dryRun=true` 且 Plan schema 合法；改边、显式状态+参数+反馈、成环 400 三种预览前后 10 类存储（plans、user_study_state、user_node_state、diagram_judgments、plan_feedback、jobs、job_events、learning_events、lectures、audio_assets）快照哈希完全一致、计划内容未变（§六 AC1）。 |
| AC2 | PASS | 固定图谱、状态、参数、显式锁定、资产快照与反馈后，连续 3 次 + 全新服务实例第 4 次请求的完整 Plan SHA-256 与响应 body 完全一致；4 条落库 payload 哈希一致且 `engine_version` 均为 `@examgraph/engine@0.1.0`（§六 AC2）。 |
| AC3 | PASS | 5 节点计划含 2 个选中的非制图任务（n1、n3）与跨日拆分节点 n2（day 3/4，core/practice）；`diagramQueue=[n5,n4,n2]` 与学习顺序去重筛选结果逐项相同，拆分节点 n2 只入队一次，非制图节点未入队（§六 AC3）。 |
| AC4 | PASS | 同用户课程 B 先建 3 个版本、课程 A 连续 25 个不同版本；A 保留恰好 20 份且为请求 5..24 的倒序，B 的 3 份历史完整未动，用户总计划数 23（§六 AC4）。 |

> 总判定规则：全部 AC 为 PASS 且附加检查全过 → `PASS`。

## 三、通过 / 失败原因

全部 AC 达成，无 FAIL/BLOCKED。

- AC1：历史计划/状态/判定/反馈/jobs/job_events/learning_events 已存在时，dry-run 三种请求均返回 200（成环为 400 `INVALID_PAYLOAD` + `details.reason='cycle'` 与闭合环 `nA→nB→nA`）；两次成功预览均带 `dryRun:true`，改边预览 tasks=6 且 Plan 哈希与已存 Plan 不同（确为重新计算），随后 10 类存储快照与 before 完全相同（整体 SHA-256 `56099872e89af34a8de7b2d77a6e638ec3d693006b9af03ca0a7b37c71c24c74`），plans 仍为 1 条且 payload 哈希等于已存 Plan。
- AC2：同一请求（含显式 `lockedTasks=[lock_core_nC...]`、`selfcheckFailed=[c]`、`misunderstood=[b]`、`today='2026-12-15'` 与固定资产快照）4 次响应均 200、body 均为 4131 字节、原始 body 完全一致，规范 JSON SHA-256 均为 `fe56f61c040b1f07ba6f1bc23ee72fb54cf6487eed45bd34bb010157e41413c7`；落库 4 条 payload 哈希全部等于响应该哈希，`engine_version` 全部为 `@examgraph/engine@0.1.0`；锁定任务与 lecture/audio 状态保留，反馈 penalty 各 0.25。
- AC3：学习顺序 `[n1,n3,n5,n4,n2]`，判定为 none/none/optional/required/required；非制图节点 n1、n3 已入主线任务，n2 的 core(day3,36min)+practice(day4,54min) 跨日拆分；期望队列与实测 `diagramQueue` 均为 `[n5,n4,n2]`，唯一且 n2 仅出现 1 次，非制图节点不在队列。
- AC4：课程 A 25 次请求响应 25 个不同 Plan 哈希；查询 DB 仅 20 行，按 `created_at desc, id desc` 对应源请求索引 `[24,23,...,5]`，请求 0..4 已被清理；课程 B 的 3 行 payload 哈希与请求倒序完全一致；按用户汇总总数 23。

## 四、复现步骤

> 环境：Windows 11 + Git Bash、Node 22、pnpm 11；Docker Postgres 16（连接串取 `.env.example` 的 `DATABASE_URL=postgresql://examgraph:examgraph_dev@localhost:5432/examgraph`），迁移已应用（`pnpm db:migrate` 幂等可复跑）。
> 独立验收脚本放在忽略目录 `.tmp/qa-api03/`（`helpers.ts`、`ac1.ts`–`ac4.ts`、`tasks.ts`），不修改仓库源码、测试断言或规格；脚本通过 `buildServer` + `app.inject` 走真实路由栈与真实 Postgres（RLS 生效），自建唯一随机用户/课程并在 `finally` 删除自建用户（级联清理）。
> 以下命令逐字可复制执行。

```bash
cd H:/ExamGraph
pnpm install
pnpm db:migrate

# 批次附加检查：全量 verify（开启 Postgres 集成门控）与 schema 一致性
EXAMGRAPH_PG_TEST=1 pnpm verify > .tmp/qa-api03/verify.log 2>&1; echo "EXIT:$?" >> .tmp/qa-api03/verify.log
pnpm schema:check

# AC1：已有历史时的 dry-run 标记、预览与零持久化副作用
pnpm exec tsx .tmp/qa-api03/ac1.ts > .tmp/qa-api03/ac1.out 2>&1; code=$?; echo "EXIT=$code"; cat .tmp/qa-api03/ac1.out

# AC2：固定输入重复请求与新实例重放，比较完整 Plan 哈希与落库 payload
pnpm exec tsx .tmp/qa-api03/ac2.ts > .tmp/qa-api03/ac2.out 2>&1; code=$?; echo "EXIT=$code"; cat .tmp/qa-api03/ac2.out

# AC3：含非制图任务与跨日拆分节点的计划，逐项比较学习顺序与 diagramQueue
pnpm exec tsx .tmp/qa-api03/ac3.ts > .tmp/qa-api03/ac3.out 2>&1; code=$?; echo "EXIT=$code"; cat .tmp/qa-api03/ac3.out

# AC4：同用户两门课程分别建历史，目标课程连续 25 版，检查每用户每课程保留 20 份
pnpm exec tsx .tmp/qa-api03/ac4.ts > .tmp/qa-api03/ac4.out 2>&1; code=$?; echo "EXIT=$code"; cat .tmp/qa-api03/ac4.out

# 任务/artifacts 核对：state 复用与跨实例、今日已开始锁定、done 排除、显式锁定、反馈、dry-run、落库同步、路由与 artifact
pnpm exec tsx .tmp/qa-api03/tasks.ts > .tmp/qa-api03/tasks.out 2>&1; code=$?; echo "EXIT=$code"; cat .tmp/qa-api03/tasks.out
```

**复现稳定性**：每次必现。脚本固定注入 `now = 2026-12-15T10:00:00.000Z`，每次生成唯一随机 user/course/node ID 隔离数据，并在结束时清理；本轮 5 个独立脚本与 `EXAMGRAPH_PG_TEST=1 pnpm verify` 均退出 0，重复运行无残留（`qa_api03_%` 用户数 0）。

**最小复现数据**：`.tmp/qa-api03/helpers.ts` + `.tmp/qa-api03/ac1.ts`–`ac4.ts`、`.tmp/qa-api03/tasks.ts`（脚本内构造最小 5 节点 `CourseGraph`、`UserStudyState` 与 lecture/audio/job 夹具；无需额外夹具文件）。

## 五、解决方案

不适用：本轮 AC1–AC4 与批次附加检查全部 PASS，无 FAIL/BLOCKED 修复项。

**验收复跑清单**（后续如有回归改动需重新执行）
- AC1、AC2、AC3、AC4 与 `.tmp/qa-api03/tasks.ts`（计划持久化/锁定/反馈/清理逻辑变更时全部复跑）
- `EXAMGRAPH_PG_TEST=1 pnpm verify`、`pnpm schema:check`、`pnpm db:migrate`

## 六、证据附录

### AC1

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/qa-api03/ac1.ts > .tmp/qa-api03/ac1.out 2>&1; code=$?; echo "EXIT=$code"; cat .tmp/qa-api03/ac1.out
```

**真实输出**

```text
CHECK existing_plan_created: PASS :: {"planParses":true,"status":200}
CHECK existing_learning_event_created: PASS :: {"status":204}
BEFORE_COUNTS {"audio_assets":1,"diagram_judgments":3,"job_events":1,"jobs":1,"learning_events":1,"lectures":1,"plan_feedback":1,"plans":1,"user_node_state":1,"user_study_state":1}
BEFORE_SNAPSHOT_SHA256 56099872e89af34a8de7b2d77a6e638ec3d693006b9af03ca0a7b37c71c24c74
CHECK dry_run_1_status_200: PASS :: {"bodyBytes":3408,"status":200}
CHECK dry_run_1_marker_true_and_schema_valid: PASS :: {"dryRun":true,"existingPlanHash":"09c67eeeb75c967c789cb0d4ca70a562c60c9183732a5256861ea61281518926","planSchemaValid":true,"previewDiagramQueue":["nC_ac13874be2d","nB_ac13874be2d","nE_ac13874be2d"],"previewDiffersFromExistingPlan":true,"previewPlanHash":"1e3565c69d65e3e8d34def32bb42fc981c6be60f78a7ac44170715ffa3bbb1b0","previewTasks":6}
CHECK dry_run_2_status_200: PASS :: {"bodyBytes":2413,"status":200}
CHECK dry_run_2_marker_true: PASS :: {"dryRun":true,"previewForcedTask":true,"previewTarget":90}
CHECK dry_run_cycle_status_400: PASS :: {"body":"{\"error\":{\"code\":\"INVALID_PAYLOAD\",\"message\":\"编辑存在循环依赖\",\"retryable\":false,\"details\":{\"reason\":\"cycle\",\"cycle\":[\"nA_ac13874be2d\",\"nB_ac13874be2d\",\"nA_ac13874be2d\"]}}}","status":400}
AFTER_COUNTS {"audio_assets":1,"diagram_judgments":3,"job_events":1,"jobs":1,"learning_events":1,"lectures":1,"plan_feedback":1,"plans":1,"user_node_state":1,"user_study_state":1}
AFTER_SNAPSHOT_SHA256 56099872e89af34a8de7b2d77a6e638ec3d693006b9af03ca0a7b37c71c24c74
CHECK store_unchanged_plans: PASS :: {"afterCount":1,"afterHash":"a7157219ac1f710f7f6ec7efae9c0c8fdc66ce72d6ebf66fd0c9cf198d512fb5","beforeCount":1,"beforeHash":"a7157219ac1f710f7f6ec7efae9c0c8fdc66ce72d6ebf66fd0c9cf198d512fb5"}
CHECK store_unchanged_user_study_state: PASS :: {"afterCount":1,"afterHash":"ad4185e5b3cb31bc3f947c0abf48d4b1ae9ea28630d61a8f255a43b81e357c16","beforeCount":1,"beforeHash":"ad4185e5b3cb31bc3f947c0abf48d4b1ae9ea28630d61a8f255a43b81e357c16"}
CHECK store_unchanged_user_node_state: PASS :: {"afterCount":1,"afterHash":"b2a79ace1929a9e9c1a48f057c6f8cd06d17649f61f41d624a13420ebe75a001","beforeCount":1,"beforeHash":"b2a79ace1929a9e9c1a48f057c6f8cd06d17649f61f41d624a13420ebe75a001"}
CHECK store_unchanged_diagram_judgments: PASS :: {"afterCount":3,"afterHash":"210a90280f247f6577c48aa45f17481210b79a111ef84e0fedff29fef9841ea7","beforeCount":3,"beforeHash":"210a90280f247f6577c48aa45f17481210b79a111ef84e0fedff29fef9841ea7"}
CHECK store_unchanged_plan_feedback: PASS :: {"afterCount":1,"afterHash":"ae9ecde68b649877c6f856bfe760ffce5d4fd55a7b78dadf949b4dc0dd22f120","beforeCount":1,"beforeHash":"ae9ecde68b649877c6f856bfe760ffce5d4fd55a7b78dadf949b4dc0dd22f120"}
CHECK store_unchanged_jobs: PASS :: {"afterCount":1,"afterHash":"3f0953497986e9ce7bebe1122c1141ddbdce3aceb93568ef4b663f337f1554be","beforeCount":1,"beforeHash":"3f0953497986e9ce7bebe1122c1141ddbdce3aceb93568ef4b663f337f1554be"}
CHECK store_unchanged_job_events: PASS :: {"afterCount":1,"afterHash":"232fb39a28d30e145d14cbd3d9f5321860e0a825068dd742fbd0dd58dabae71d","beforeCount":1,"beforeHash":"232fb39a28d30e145d14cbd3d9f5321860e0a825068dd742fbd0dd58dabae71d"}
CHECK store_unchanged_learning_events: PASS :: {"afterCount":1,"afterHash":"a1bc79be3a1a32f3a95b9865085193f38fc4c6d4c28bff543105667238282887","beforeCount":1,"beforeHash":"a1bc79be3a1a32f3a95b9865085193f38fc4c6d4c28bff543105667238282887"}
CHECK store_unchanged_lectures: PASS :: {"afterCount":1,"afterHash":"b1c495e3be7c254bc664a7a29edd847a34a222522333ae5547663d146e4d61bd","beforeCount":1,"beforeHash":"b1c495e3be7c254bc664a7a29edd847a34a222522333ae5547663d146e4d61bd"}
CHECK store_unchanged_audio_assets: PASS :: {"afterCount":1,"afterHash":"b52e9e23f6129b1aa870e34cda4d5a8e2d5c819f619627b1eeff4a357d23f059","beforeCount":1,"beforeHash":"b52e9e23f6129b1aa870e34cda4d5a8e2d5c819f619627b1eeff4a357d23f059"}
CHECK plan_content_unchanged: PASS :: {"existingPlanHash":"09c67eeeb75c967c789cb0d4ca70a562c60c9183732a5256861ea61281518926","storedPayloadHash":"09c67eeeb75c967c789cb0d4ca70a562c60c9183732a5256861ea61281518926","storedPlanCount":1}
CHECK all_dry_runs_no_side_effect: PASS :: {"afterHash":"56099872e89af34a8de7b2d77a6e638ec3d693006b9af03ca0a7b37c71c24c74","beforeHash":"56099872e89af34a8de7b2d77a6e638ec3d693006b9af03ca0a7b37c71c24c74","fixedNow":"2026-12-15T10:00:00.000Z"}
RESULT PASS failures=0
```

**判定**：PASS

### AC2

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/qa-api03/ac2.ts > .tmp/qa-api03/ac2.out 2>&1; code=$?; echo "EXIT=$code"; cat .tmp/qa-api03/ac2.out
```

**真实输出**

```text
REPLAY_RESPONSES [{"bodyBytes":4131,"planSha256":"fe56f61c040b1f07ba6f1bc23ee72fb54cf6487eed45bd34bb010157e41413c7","request":1,"status":200},{"bodyBytes":4131,"planSha256":"fe56f61c040b1f07ba6f1bc23ee72fb54cf6487eed45bd34bb010157e41413c7","request":2,"status":200},{"bodyBytes":4131,"planSha256":"fe56f61c040b1f07ba6f1bc23ee72fb54cf6487eed45bd34bb010157e41413c7","request":3,"status":200},{"bodyBytes":4131,"planSha256":"fe56f61c040b1f07ba6f1bc23ee72fb54cf6487eed45bd34bb010157e41413c7","request":4,"status":200}]
CHECK all_replay_http_200: PASS :: {"statuses":[200,200,200,200]}
CHECK all_replay_payload_sha256_equal: PASS :: {"hashes":["fe56f61c040b1f07ba6f1bc23ee72fb54cf6487eed45bd34bb010157e41413c7","fe56f61c040b1f07ba6f1bc23ee72fb54cf6487eed45bd34bb010157e41413c7","fe56f61c040b1f07ba6f1bc23ee72fb54cf6487eed45bd34bb010157e41413c7","fe56f61c040b1f07ba6f1bc23ee72fb54cf6487eed45bd34bb010157e41413c7"]}
CHECK all_replay_raw_body_identical: PASS :: {"bodyLengths":[4131,4131,4131,4131],"firstAndLastEqual":true}
PLAN_SUMMARY {"audioQueue":["nC_ac26ab66eab","nA_ac26ab66eab","nD_ac26ab66eab"],"diagramQueue":["nC_ac26ab66eab","nE_ac26ab66eab","nB_ac26ab66eab"],"expected":{"after":85,"before":19.5,"feasible":true,"target":80,"threshold":80},"judgments":5,"lockedPresent":true,"taskLectureStatuses":{"nA_ac26ab66eab":{"audioStatus":"ready","lectureStatus":"ready"},"nB_ac26ab66eab":{"audioStatus":"none","lectureStatus":"degraded"},"nC_ac26ab66eab":{"audioStatus":"none","lectureStatus":"pending"}},"tasks":7,"warnings":[]}
CHECK plan_schema_valid_and_locked_task_kept: PASS :: {"lockedTaskId":"lock_core_nC_ac26ab66eab","taskIds":["lock_core_nC_ac26ab66eab","nA_ac26ab66eab:core","nD_ac26ab66eab:core","nE_ac26ab66eab:core","nE_ac26ab66eab:practice","nB_ac26ab66eab:core","nB_ac26ab66eab:practice"],"taskLectureStatuses":{"nA_ac26ab66eab":{"audioStatus":"ready","lectureStatus":"ready"},"nB_ac26ab66eab":{"audioStatus":"none","lectureStatus":"degraded"},"nC_ac26ab66eab":{"audioStatus":"none","lectureStatus":"pending"}}}
CHECK fixed_feedback_reflected: PASS :: {"misunderstoodPenalty":0.25,"selfcheckFailedPenalty":0.25}
STORED_PLANS [{"engine_version":"@examgraph/engine@0.1.0","id":"p_9e51fdbd-c4fc-4ec1-b1be-e997dac4f6d5","payloadSha256":"fe56f61c040b1f07ba6f1bc23ee72fb54cf6487eed45bd34bb010157e41413c7","row":1},{"engine_version":"@examgraph/engine@0.1.0","id":"p_f665a8d2-650f-4250-b2db-152001fc62ee","payloadSha256":"fe56f61c040b1f07ba6f1bc23ee72fb54cf6487eed45bd34bb010157e41413c7","row":2},{"engine_version":"@examgraph/engine@0.1.0","id":"p_da0c814e-34dc-46c6-abfb-3951bab83e65","payloadSha256":"fe56f61c040b1f07ba6f1bc23ee72fb54cf6487eed45bd34bb010157e41413c7","row":3},{"engine_version":"@examgraph/engine@0.1.0","id":"p_27dc276a-e35a-4b5c-9b44-fa249a49ee06","payloadSha256":"fe56f61c040b1f07ba6f1bc23ee72fb54cf6487eed45bd34bb010157e41413c7","row":4}]
CHECK stored_plan_rows_count_4: PASS :: {"count":4}
CHECK stored_payload_hashes_match_replayed_plan: PASS :: {"replayHash":"fe56f61c040b1f07ba6f1bc23ee72fb54cf6487eed45bd34bb010157e41413c7","storedHashes":["fe56f61c040b1f07ba6f1bc23ee72fb54cf6487eed45bd34bb010157e41413c7","fe56f61c040b1f07ba6f1bc23ee72fb54cf6487eed45bd34bb010157e41413c7","fe56f61c040b1f07ba6f1bc23ee72fb54cf6487eed45bd34bb010157e41413c7","fe56f61c040b1f07ba6f1bc23ee72fb54cf6487eed45bd34bb010157e41413c7"]}
CHECK stored_engine_version_fixed: PASS :: {"engineVersions":["@examgraph/engine@0.1.0","@examgraph/engine@0.1.0","@examgraph/engine@0.1.0","@examgraph/engine@0.1.0"]}
RESULT PASS failures=0
```

**判定**：PASS

### AC3

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/qa-api03/ac3.ts > .tmp/qa-api03/ac3.out 2>&1; code=$?; echo "EXIT=$code"; cat .tmp/qa-api03/ac3.out
```

**真实输出**

```text
CHECK plan_http_200: PASS :: {"bodyBytes":4085,"status":200}
PLAN_TASKS [{"day":1,"diagram":"none","kind":"core","minutes":15,"nodeId":"n1_8bd26062"},{"day":1,"diagram":"none","kind":"core","minutes":20,"nodeId":"n3_8bd26062"},{"day":1,"diagram":"optional","kind":"core","minutes":20,"nodeId":"n5_8bd26062"},{"day":2,"diagram":"required","kind":"core","minutes":30,"nodeId":"n4_8bd26062"},{"day":2,"diagram":"required","kind":"practice","minutes":45,"nodeId":"n4_8bd26062"},{"day":3,"diagram":"required","kind":"core","minutes":36,"nodeId":"n2_8bd26062"},{"day":4,"diagram":"required","kind":"practice","minutes":54,"nodeId":"n2_8bd26062"}]
PLAN_JUDGMENTS [{"confusion":0.32,"diagram":"none","modes":["listen","read"],"nodeId":"n1_8bd26062"},{"confusion":0.405,"diagram":"none","modes":["listen","read"],"nodeId":"n3_8bd26062"},{"confusion":0.48,"diagram":"optional","modes":["visual","practice","read"],"nodeId":"n5_8bd26062"},{"confusion":0.79,"diagram":"required","modes":["practice","visual","read"],"nodeId":"n4_8bd26062"},{"confusion":0.82,"diagram":"required","modes":["visual","practice","read"],"nodeId":"n2_8bd26062"}]
LEARNING_ORDER {"actualDiagramQueue":["n5_8bd26062","n4_8bd26062","n2_8bd26062"],"diagramBudget":24,"expectedDiagramQueue":["n5_8bd26062","n4_8bd26062","n2_8bd26062"],"learningOrder":["n1_8bd26062","n3_8bd26062","n5_8bd26062","n4_8bd26062","n2_8bd26062"],"nonDiagramSelected":["n1_8bd26062","n3_8bd26062"],"planHash":"d0f4fce442e3460178294bb8a90d2a9f2e8f5d669fabdd4b0a9e92964d2aba79"}
SPLIT_NODES [{"days":[2],"kinds":["core","practice"],"nodeId":"n4_8bd26062","taskCount":2},{"days":[3,4],"kinds":["core","practice"],"nodeId":"n2_8bd26062","taskCount":2}]
CHECK has_selected_non_diagram_task: PASS :: {"actualQueue":["n5_8bd26062","n4_8bd26062","n2_8bd26062"],"nodeIds":["n1_8bd26062","n3_8bd26062"]}
CHECK has_cross_day_split_node: PASS :: {"splitNodes":[{"days":[2],"kinds":["core","practice"],"nodeId":"n4_8bd26062","taskCount":2},{"days":[3,4],"kinds":["core","practice"],"nodeId":"n2_8bd26062","taskCount":2}]}
CHECK judgments_unique_per_node: PASS :: {"judgments":5,"uniqueJudgments":5}
CHECK diagram_queue_equals_learning_order_filtered: PASS :: {"actualQueue":["n5_8bd26062","n4_8bd26062","n2_8bd26062"],"expectedQueue":["n5_8bd26062","n4_8bd26062","n2_8bd26062"],"learningOrder":["n1_8bd26062","n3_8bd26062","n5_8bd26062","n4_8bd26062","n2_8bd26062"]}
CHECK diagram_queue_deduplicated: PASS :: {"actualQueue":["n5_8bd26062","n4_8bd26062","n2_8bd26062"],"uniqueCount":3}
CHECK cross_day_split_diagram_node_in_queue_once: PASS :: {"actualQueue":["n5_8bd26062","n4_8bd26062","n2_8bd26062"],"splitDiagramNodes":[{"days":[3,4],"kinds":["core","practice"],"nodeId":"n2_8bd26062","taskCount":2}]}
CHECK non_diagram_nodes_not_in_queue: PASS :: {"actualQueue":["n5_8bd26062","n4_8bd26062","n2_8bd26062"],"nonDiagramSelected":["n1_8bd26062","n3_8bd26062"]}
CHECK all_non_none_judgments_allocated: PASS :: {"actualQueue":["n5_8bd26062","n4_8bd26062","n2_8bd26062"],"nonNoneCount":3,"summary":{"diagramRequired":2,"listenFirst":2,"totalNodes":5}}
RESULT PASS failures=0
```

**判定**：PASS

### AC4

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/qa-api03/ac4.ts > .tmp/qa-api03/ac4.out 2>&1; code=$?; echo "EXIT=$code"; cat .tmp/qa-api03/ac4.out
```

**真实输出**

```text
GENERATED {"courseA":{"firstHash":"bde35f726d8c21f94324c8ace59b5dfbc9a49bccf066aa053defbf45bcf6e555","lastHash":"d142e37a328f2d3b6717af73522bd4904360f27c8fd8a98b5968baa112fd46eb","requests":25,"uniquePayloads":25},"courseB":{"hashes":["65df2eff47a19710fa4857ecfaf5d4652f44bb71197122a4972a5d74a5e1ffa8","b03d1bc8e5dff02f97f0c3761975eb360292635887234a7df5f31ed3e8ac4462","dcfcbc275d3e77f07bf84aca6abc50d1e39609dfb182d378dde35efd69ceee39"],"requests":3,"uniquePayloads":3}}
CHECK 25_distinct_course_a_versions_generated: PASS :: {"total":25,"uniqueA":25}
CHECK 3_distinct_course_b_versions_generated: PASS :: {"total":3,"uniqueB":3}
STORED {"courseA":{"count":20,"matchesLast20Requests":true,"retainedSourceIndicesDesc":[24,23,22,21,20,19,18,17,16,15,14,13,12,11,10,9,8,7,6,5],"storedHashes":["d142e37a328f2d3b6717af73522bd4904360f27c8fd8a98b5968baa112fd46eb","7d8eaa78e2bc5d3f2cc4175822a5fbe7964a8d739022f4a451c126de981c2bc4","4803758291806ff97579e3af632af066d6ea169ea17beb9d40a03e8d176ac307","6fd7359cf30364c2903cff69f39a31acda2b3e2dafe192c4c13a62be61a0b8a1","630b9221db498d287b1f6c8e1dfbec90bda426cbcf7d293e6ceb0dfa7a108661","c4a2aac7954e5b43521ed97afb46f3eae4b8d258bb1946a057ee11fc24dc9f9b","5cc05f387e9e969ea935d08afa156d1a26a2bb37c47e301b72c5d7f18e457e36","a87027cd6994939edbedb6e582ef53d642c9cd17efb60ae72c65c91ea78f503d","3de1d84c70e0dfb7d38e6f3d6249c330bed0b9e7bcd579d09b7e71fb22bf53c7","9d51f88ca4687d1d46fda0d3caaebfd721ff6c5bf81ab2344fa4e0b9241a46b9","54465b96de4218b57af77c18de1c95b72406d5e74e7557f111e6b792b2fab1bf","9547f09f9f0f91625125c081b2bbb59e61815df5155bf1af4001767b087fb03c","a446eb263b232f02f93af928fece68efc9b7840b68e1b276bd497b99216cf675","b92dddca1a366cf9ee1931fea3ec79640a6fbe9bd789beba8efa3efa330edac6","d42d31f471053b1b7d4cc5a199a0b6252dcc277cfd845ac9b86aca7d92993a06","b7c1cf3591e3c1d9d4897b19ab332068720f39a3660f4c813a9cb660a39f2c80","6eabf1d6e27204f7fe3f954a91b0431863073435995378261319ce2bca25b7a2","c649c892ccf33e84eea1c992ae311639f2059d0d9dbf4ac472220adee55bae91","d931464b428791f6e29929077f1e79e251826c64bc2f54a6887f112ec96945ae","98c46f750ce2819afa9958b9c8820e95ad0c10e24cb5e154795e676d0fc78443"]},"courseB":{"count":3,"matchesAll3Requests":true,"storedHashes":["dcfcbc275d3e77f07bf84aca6abc50d1e39609dfb182d378dde35efd69ceee39","b03d1bc8e5dff02f97f0c3761975eb360292635887234a7df5f31ed3e8ac4462","65df2eff47a19710fa4857ecfaf5d4652f44bb71197122a4972a5d74a5e1ffa8"]}}
CHECK course_a_retained_exactly_20: PASS :: {"count":20}
CHECK course_a_retained_last_20_versions_desc: PASS :: {"expectedSourceIndicesDesc":[24,23,22,21,20,19,18,17,16,15,14,13,12,11,10,9,8,7,6,5],"retainedSourceIndicesDesc":[24,23,22,21,20,19,18,17,16,15,14,13,12,11,10,9,8,7,6,5]}
CHECK course_b_history_complete_3: PASS :: {"count":3}
CHECK course_b_payloads_unchanged: PASS :: {"bStoredHashes":["dcfcbc275d3e77f07bf84aca6abc50d1e39609dfb182d378dde35efd69ceee39","b03d1bc8e5dff02f97f0c3761975eb360292635887234a7df5f31ed3e8ac4462","65df2eff47a19710fa4857ecfaf5d4652f44bb71197122a4972a5d74a5e1ffa8"],"expectedBHashes":["dcfcbc275d3e77f07bf84aca6abc50d1e39609dfb182d378dde35efd69ceee39","b03d1bc8e5dff02f97f0c3761975eb360292635887234a7df5f31ed3e8ac4462","65df2eff47a19710fa4857ecfaf5d4652f44bb71197122a4972a5d74a5e1ffa8"]}
DB_COUNTS {"byCourse":[{"course_id":"c_9af9b3dd-3946-425f-bddf-70ced1fdc2c0","n":3},{"course_id":"c_a0be3746-2469-43f0-934b-8107404c9f6a","n":20}],"courseAId":"c_a0be3746-2469-43f0-934b-8107404c9f6a","courseBId":"c_9af9b3dd-3946-425f-bddf-70ced1fdc2c0","total":23}
CHECK total_user_plans_23: PASS :: {"byCourse":[{"course_id":"c_9af9b3dd-3946-425f-bddf-70ced1fdc2c0","n":3},{"course_id":"c_a0be3746-2469-43f0-934b-8107404c9f6a","n":20}],"total":23}
RESULT PASS failures=0
```

**判定**：PASS

### 任务与 artifacts 核对

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/qa-api03/tasks.ts > .tmp/qa-api03/tasks.out 2>&1; code=$?; echo "EXIT=$code"; cat .tmp/qa-api03/tasks.out
```

**真实输出**

```text
CHECK state_patch_via_api01_200: PASS :: {"status":200}
CHECK cross_instance_state_readback: PASS :: {"nodeStateA":{"p":0.4,"source":"manual","updatedAt":"2026-12-15T09:00:00.000Z"},"progressC":{"mode":"read","sectionId":"sec-1"},"status":200,"target":60}
CHECK dry_run_reads_stored_state_and_derives_params: PASS :: {"dryRun":true,"expected":{"after":39,"before":22.5,"feasible":true,"target":60,"threshold":65},"status":200,"tasks":2}
CHECK dry_run_feedback_preview_only_not_persisted: PASS :: {"penaltyB":0.25,"storedFeedbackRows":0}
CHECK baseline_plan_200: PASS :: {"status":200,"tasks":4}
CHECK learning_event_api01_204: PASS :: {"status":204}
IMPLICIT_LOCK_PLAN {"status":200,"tasks":[{"day":1,"id":"nD_taskse118acc4:core","kind":"core","nodeId":"nD_taskse118acc4"},{"day":1,"id":"nC_taskse118acc4:core","kind":"core","nodeId":"nC_taskse118acc4"}],"warnings":["已锁定任务超过当日容量，已保留且该日不再新增任务"]}
CHECK implicit_lock_keeps_today_started_nodes: PASS :: {"nodeIds":["nD_taskse118acc4","nC_taskse118acc4"],"warnings":["已锁定任务超过当日容量，已保留且该日不再新增任务"]}
CHECK done_node_not_locked_and_started_node_kept: PASS :: {"nodeIds":["nC_taskse118acc4"]}
CHECK unknown_body_field_rejected_400: PASS :: {"body":"{\"error\":{\"code\":\"INVALID_PAYLOAD\",\"message\":\"请求参数不符合契约\",\"retryable\":false,\"details\":{\"issues\":[{\"path\":\"\",\"code\":\"unrecognized_keys\"}]}}}","status":400}
CHECK explicit_locked_task_preserved_under_tight_budget: PASS :: {"lockedTaskId":"nC_taskse118acc4:core","status":200,"tasks":[{"id":"nC_taskse118acc4:core","nodeId":"nC_taskse118acc4"}]}
CHECK feedback_persisted_on_plan: PASS :: {"penaltyC":0.25,"penaltyD":0.25,"status":200}
FEEDBACK_ROWS_AFTER_PLAN [{"kind":"misunderstood","node_id":"nD_taskse118acc4"},{"kind":"selfcheck_failed","node_id":"nC_taskse118acc4"}]
CHECK feedback_carried_to_next_request_and_new_instance: PASS :: {"penaltyC":0.25,"penaltyD":0.25,"samePlanPayloadAsFb1":true,"status":200}
CHECK feedback_clear_with_empty_arrays: PASS :: {"penaltyC":0,"penaltyD":0,"status":200,"storedRows":0}
CHECK plan_persists_state_and_syncs_node_state: PASS :: {"storedNodeStateA":{"p":0.45,"source":"manual","updatedAt":"2026-12-15T09:00:00.000Z"},"userNodeStateRows":[{"node_id":"nA_taskse118acc4","p":0.45,"source":"manual"}]}
CHECK artifact_and_registration_present: PASS :: {"fixedNow":"2026-12-15T10:00:00.000Z","migrationPath":"packages/db/drizzle/0002_api03.sql","plansRouteLines":688,"plansRoutePath":"apps/api/src/routes/plans.ts","registeredInServer":true}
RESULT PASS failures=0
```

**判定**：PASS

**tasks / artifacts 逐项核对**
- task 1「复用 API-01 已接通的 state 写入，接入已完成/今日已开始任务锁定、反馈及跨设备进度」：`state_patch_via_api01_200`、`cross_instance_state_readback`、`dry_run_reads_stored_state_and_derives_params`（读取已存 state，target 60 推导 threshold 65）、`implicit_lock_keeps_today_started_nodes`（learning_events 当日 d + state.progress c 在 30 分钟紧预算下均保留并告警）、`done_node_not_locked_and_started_node_kept`（done d 排除、c 保留）、`explicit_locked_task_preserved_under_tight_budget`、`feedback_persisted_on_plan` / `feedback_carried_to_next_request_and_new_instance` / `feedback_clear_with_empty_arrays`、`dry_run_feedback_preview_only_not_persisted`、`plan_persists_state_and_syncs_node_state` 均为 PASS。
- task 2「POST /courses/:id/plan（含 design）」：AC2/AC3 真实入口响应经 `PlanSchema.parse` 成功且包含 `tasks`、`design.judgments`、`design.diagramQueue`、`design.audioQueue`、`design.summary`；AC2 输出 `PLAN_SUMMARY` 可见 5 条 judgment 与队列。
- task 3「POST /courses/:id/plan/dry-run（改边/纳入预览，不落库）」：AC1 三种预览与 `dryRun:true`、cycle 400、零副作用证据见 §六 AC1；tasks 另验证 dry-run 读取服务端已存 state 与反馈不落库。
- task 4「plans 表保留最近 20 份」：AC4 证据见 §六 AC4（A 保留 20、B 完整 3、总计 23）。
- artifact `apps/api/src/routes/plans.ts`：存在且 687 行，已在 `apps/api/src/server.ts` 注册 `registerPlanRoutes(api, { pool: activePool, now })`（`artifact_and_registration_present` PASS，原始 `wc -l` 与 diff 见 §七）；附带迁移 `packages/db/drizzle/0002_api03.sql`（31 行）已加入 journal 并应用。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `EXAMGRAPH_PG_TEST=1 pnpm verify` | PASS | 退出码 0；lint、typecheck、全部 workspace test（含 PG 集成门控）、check:boundaries、check:strict 正反例全阶段原文见下方「全量 verify 原文」与 `.tmp/qa-api03/verify.log` |
| 本 feature 的公开契约 | PASS | `packages/schema` 无改动、`pnpm schema:check` 32/32 一致；API 路径符合 §7.1；迁移 `0002_api03.sql` 仅新增 `api.plan_feedback` + RLS + 授权；ADR-3 边界 88 文件 0 违规；原文见下方 |
| 无密钥入库 | PASS | 新增文件扫描无凭据；`server.ts` 新增行仅为 `registerPlanRoutes` import 与注册；原文见下方 |

### 全量 verify 原文

**执行命令**

```bash
mkdir -p .tmp/qa-api03 && (EXAMGRAPH_PG_TEST=1 pnpm verify > .tmp/qa-api03/verify.log 2>&1; echo "EXIT:$?" >> .tmp/qa-api03/verify.log)
```

**真实输出（`.tmp/qa-api03/verify.log` 全文，124 行）**

```text
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
Scope: 9 of 10 workspace projects
packages/schema typecheck$ tsc --noEmit -p tsconfig.json
packages/schema typecheck: Done
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
packages/db typecheck$ tsc --noEmit -p tsconfig.json
apps/web typecheck$ vue-tsc --noEmit -p tsconfig.json
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck: Done
packages/media typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck: Done
packages/db typecheck: Done
packages/media typecheck: Done
apps/web typecheck: Done
packages/agent typecheck$ tsc --noEmit -p tsconfig.json
packages/eval typecheck$ tsc --noEmit -p tsconfig.json
packages/eval typecheck: Done
packages/agent typecheck: Done
apps/api typecheck$ tsc --noEmit -p tsconfig.json
apps/api typecheck: Done
$ pnpm -r test && vitest run
Scope: 9 of 10 workspace projects
packages/schema test$ vitest run
packages/schema test:  RUN  v5.1.2 H:/ExamGraph/packages/schema
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  81 passed (81)
packages/schema test:    Start at  16:58:03
packages/schema test:    Duration  293ms (import 59%, tests 25%, transform 13%, worker 3%)
packages/schema test: Done
apps/web test$ vitest run
packages/engine test$ vitest run
packages/docparse test$ vitest run
packages/db test$ vitest run
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/packages/docparse
packages/db test:  RUN  v5.1.2 H:/ExamGraph/packages/db
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/packages/engine
apps/web test:  RUN  v5.1.2 H:/ExamGraph/apps/web
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/docparse test:    Start at  16:58:04
packages/docparse test:    Duration  1.35s (tests 48%, import 39%, transform 7%, worker 5%)
packages/docparse test: Done
packages/media test$ vitest run
packages/media test:  RUN  v5.1.2 H:/ExamGraph/packages/media
packages/media test:  Test Files  4 passed (4)
packages/media test:       Tests  35 passed (35)
packages/media test:    Start at  16:58:06
packages/media test:    Duration  411ms (import 71%, tests 13%, transform 11%, worker 5%)
packages/media test: Done
apps/web test:  Test Files  5 passed (5)
apps/web test:       Tests  30 passed (30)
apps/web test:    Start at  16:58:04
apps/web test:    Duration  2.11s (environment 86%, import 9%, tests 3%, transform 2%, worker 1%)
apps/web test: Done
packages/db test:  Test Files  2 passed (2)
packages/db test:       Tests  44 passed (44)
packages/db test:    Start at  16:58:04
packages/db test:    Duration  3.33s (tests 54%, import 44%, worker 1%, transform 1%)
packages/db test: Done
packages/engine test:  Test Files  14 passed (14)
packages/engine test:       Tests  207 passed (207)
packages/engine test:    Start at  16:58:04
packages/engine test:    Duration  41.79s (tests 94%, import 5%, transform 1%, worker 1%)
packages/engine test: Done
packages/eval test$ vitest run
packages/agent test$ vitest run
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/packages/eval
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/packages/agent
packages/eval test:  Test Files  6 passed (6)
packages/eval test:       Tests  32 passed (32)
packages/eval test:    Start at  16:58:46
packages/eval test:    Duration  2.96s (tests 76%, import 19%, transform 3%, worker 2%)
packages/eval test: Done
packages/agent test:  Test Files  13 passed (13)
packages/agent test:       Tests  101 passed (101)
packages/agent test:    Start at  16:58:46
packages/agent test:    Duration  3.54s (tests 51%, import 41%, transform 7%, worker 1%)
packages/agent test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/apps/api
apps/api test: {"level":30,"time":1797325131766,"pid":96064,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1797325131770,"pid":96064,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":2.3956000000000586,"msg":"request completed"}
apps/api test:  Test Files  17 passed (17)
apps/api test:       Tests  94 passed (94)
apps/api test:    Start at  16:58:50
apps/api test:    Duration  8.25s (tests 73%, import 24%, transform 2%, worker 1%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph


 Test Files  14 passed (14)
      Tests  115 passed (115)
   Start at  16:58:59
   Duration  6.51s (tests 90%, import 8%, transform 1%, worker 1%)

$ tsx scripts/check-boundaries.ts
== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==

[packages/schema] 扫描 13 个源文件，命中 0 处

[packages/engine] 扫描 32 个源文件，命中 0 处

[packages/docparse] 扫描 43 个源文件，命中 0 处

合计：88 个文件，0 处违规（允许范围：0）
$ tsx scripts/check-strict.ts
== 严格模式正向验证（真实代码零错误） ==
PASS  根 tsconfig 无错误
$ tsx scripts/check-strict.ts "--negative"
== 严格模式反例验证（探针必须被 tsc 抓到） ==
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
.tmp/strict-0NbO5M/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-0NbO5M/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-0NbO5M/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-0NbO5M/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
EXIT:0
```

### 公开契约与基线检查原文

**执行命令**

```bash
cd H:/ExamGraph
git status --porcelain && echo '---DIFFSTAT---' && git diff --stat && echo '---UNTRACKED-LINES---' && wc -l apps/api/src/routes/plans.ts apps/api/src/api03.integration.test.ts packages/db/drizzle/0002_api03.sql
pnpm schema:check
pnpm db:migrate
grep -n "app.post('/api/v1/courses.*plan" apps/api/src/routes/plans.ts
git diff -- apps/api/src/server.ts && echo '---NEW-FILES-SECRET-SCAN---' && grep -nEi 'password|secret|api[_-]?key|token|bearer' apps/api/src/routes/plans.ts apps/api/src/api03.integration.test.ts packages/db/drizzle/0002_api03.sql || true
```

**真实输出（基线 `git status` / `git diff --stat` / 未跟踪行数）**

```text
 M apps/api/src/server.ts
 M docs/handoff.md
 M packages/db/drizzle/meta/_journal.json
?? apps/api/src/api03.integration.test.ts
?? apps/api/src/routes/plans.ts
?? packages/db/drizzle/0002_api03.sql
---DIFFSTAT---
 apps/api/src/server.ts                 |  5 +++++
 docs/handoff.md                        | 13 +++++++++++++
 packages/db/drizzle/meta/_journal.json |  7 +++++++
 3 files changed, 25 insertions(+)
---UNTRACKED-LINES---
  687 apps/api/src/routes/plans.ts
  956 apps/api/src/api03.integration.test.ts
   31 packages/db/drizzle/0002_api03.sql
 1674 total
```

**真实输出（`pnpm schema:check`，退出 0）**

```text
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
```

**真实输出（`pnpm db:migrate`，退出 0）**

```text
$ tsx scripts/db-migrate.ts
== 迁移（目标 localhost:5432/examgraph）==
迁移目录：H:\ExamGraph\packages\db\drizzle
月份分区已就绪
已应用迁移数：3
迁移完成
```

**真实输出（计划路由路径）**

```text
612:  app.post('/api/v1/courses/:id/plan', async (request, reply) => {
651:  app.post('/api/v1/courses/:id/plan/dry-run', async (request, reply) => {
```

**真实输出（`server.ts` diff 与新文件凭据扫描）**

```text
diff --git a/apps/api/src/server.ts b/apps/api/src/server.ts
index f43d7e4..6103dba 100644
--- a/apps/api/src/server.ts
+++ b/apps/api/src/server.ts
@@ -30,6 +30,7 @@ import { UserRateLimiter } from './rate-limit.js';
 import { registerCourseRoutes } from './routes/courses.js';
 import { registerJobRoutes } from './routes/jobs.js';
 import type { IngestJob } from './routes/jobs.js';
+import { registerPlanRoutes } from './routes/plans.js';
 import { createObjectStoreFromEnv } from './storage.js';
 import type { ObjectStore } from './storage.js';
 
@@ -178,6 +179,10 @@ export function buildServer(options: ServerOptions = {}) {
         streamCleanups.add(cleanup);
       },
     });
+    registerPlanRoutes(api, {
+      pool: activePool,
+      now,
+    });
   });
 
   return app;
---NEW-FILES-SECRET-SCAN---
apps/api/src/api03.integration.test.ts:201:    return { authorization: `Bearer ${userId}` };
```

**契约核对说明**
- 公开字段/包导出：`git status` 与 `git diff --stat` 显示 `packages/schema/src/` 无任何修改，32 个 JSON Schema 与 Zod 一致；`PlanSchema` 响应未新增/改动字段；`docs/handoff.md` 记录本轮 API-03 口径。
- API 路径：仅注册 §7.1 要求的 `POST /api/v1/courses/:id/plan`（plans.ts:612）与 `POST /api/v1/courses/:id/plan/dry-run`（plans.ts:651）；鉴权、限流、统一错误体复用现有 `/api/v1` 钩子/错误处理器。
- 迁移：`0002_api03.sql` 新增 `api.plan_feedback`（复合主键 `(user_id, course_id, node_id, kind)`、kind CHECK、索引、owner+课程归属 RLS、`examgraph_app` 授权），未改动 16 张公开表结构；`pnpm db:migrate` 幂等显示已应用 3 个迁移。
- 包边界：verify 中 `check:boundaries` 扫描 `packages/{schema,engine,docparse}` 88 文件 0 违规；API-03 仅改 `apps/api` 与迁移/文档/测试。
- 密钥：新文件扫描仅命中集成测试内 `Bearer ${userId}` 请求头格式字面量；`server.ts` 新增 5 行仅路由 import/注册，无新增凭据或默认密码（文件内既有本地默认 DSN 为基线原有）。

## 八、规格疑问（可选）

无。AC1–AC4 与 `examgraph.md` §7.1/§4.11/§3.7/§4.6、handoff §十一 API-01/ENGINE-10/API-03 公开口径一致，未发现冲突或不可机器判定项。

## 九、结论摘要（不超过 5 行）

API-03 round 1 全部 4 条 AC PASS，tasks 与 artifact 核对完成；共同基线 `EXAMGRAPH_PG_TEST=1 pnpm verify` 退出 0、`pnpm schema:check` 32/32 一致、ADR-3 边界 0 违规、无密钥入库。无 FAIL/BLOCKED 项，不影响其他 feature。建议归档并更新 QA 索引/feature 状态后提交。

