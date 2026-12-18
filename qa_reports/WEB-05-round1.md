# 验收报告 · WEB-05

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | WEB-05 |
| feature_title | 微测页：每章 2–3 题，3–5 分钟完成，进度条，可跳过并手动初始化 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-18 / T7** |
| 报告生成时间 | 2026-12-18 17:38 |
| 代码基线 | dev 分支 `git rev-parse HEAD` = `a1f4af84ab144300e08dcfe72cafd3629c9fb231` + 工作区待提交变更；`git status --porcelain` 候选工作区 19 行（8 修改、2 删除、9 未跟踪；验收前后逐行一致）；验收方仅新增本报告与 `qa_reports/WEB-03-round1.md`，未修改任何候选源码/断言/规格 |
| 验收方 | QA-WEB03-WEB05-R1（独立验收子代理，未参与实现） |
| 判定 | **FAIL** |

## 二、验收结果

**总判定：`FAIL`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | FAIL | 三章共 9 题夹具各章题数 3/3/3、一次一屏、进度/剩余题数、9 次 `/grade` 完整提交与 ENGINE-08 初始化写入均通过，UI 计时器从 00:00 走到 00:01；但候选工作区不存在人工计时记录（真实人试做时间无法证实/未提供），按 `qa_template.md` §3.2/§3.5 人工凭据缺失 → FAIL（§六 AC1）。 |
| AC2 | PASS | 跳过微测手动选择 ch1 红/ch2 黄/ch3 绿并确认，无 `/grade` 调用；真实 DB `public.user_node_state` 与 `api.user_study_state` 均为 `n1/n2/n3/n4 = 0.15/0.55/0.90/0.90`、`source='manual'`（§六 AC2）。 |
| AC3 | PASS | 首次加载全部响应、`GET /quiz`、真实 `/jobs/:jobId/events` SSE、客户端源码/预置检索均无 `answerKey`/`explanation`/`numericTolerance` 或解释 sentinel；显式容差 0.5（q3）与默认容差（q5 key=-200→2）经 `/grade` 边界判分正确，判分后 UI 显示正确性与解析（§六 AC3）。 |

> 总判定规则：全部 AC 为 PASS 且附加检查全过 → `PASS`；任一 AC 为 FAIL → `FAIL`。本轮 WEB-05 AC1 因人工计时记录缺失判 FAIL，AC2/AC3 与批次附加检查通过。

## 三、通过 / 失败原因

### AC1 失败

- **期望**：对三章共 9 题的课程统计各章题数为每章 2–3 题，完整提交并写入掌握度，同时提供代表性真人试做时间的人工计时记录，证明目标作答时长 3–5 分钟（`feature_list.json:1178` AC1 evidence：「各章题数、完整提交和人工计时记录」）。
- **实际**：三章题数实测 `3/3/3`（共 9 题），逐章一次一屏并完整提交 9 次 `/grade`，`POST /state` 写入真实 DB（`qa5a_n1/n2/n3` p=0.72 source=quiz、`qa5a_n4` p=0.51 source=default）；UI 计时器 `00:00`→`00:01`，自动填写流程总用时 `00:02`。验收方明确**不以自动化流程耗时冒充真人试做时间**。候选工作区检索不到任何人工计时记录文件：`grep` 仅命中 `feature_list.json:1178` 的规范文本，`find` 无匹配（命令与原文见 §六 AC1）；候选变更清单中也没有计时记录产物。
- **定位**：`feature_list.json:1178`（AC1 验收证据要求含「人工计时记录」）；候选实现仅有运行中计时器与提示文案（`apps/web/src/views/Quiz.vue:46-51` 启动/定时器、`Quiz.vue:93-96` `formatElapsed`、`Quiz.vue:199-204` `setInterval`、`Quiz.vue:216-219` 「每章 2–3 题，约 3–5 分钟」与 `quiz-timer`），没有记录/存证真人试做时长的产物；`docs/`、`data/`、`apps/web/` 下均无人工计时记录文件。
- **影响范围**：WEB-05 AC1 的「目标作答时长 3–5 分钟」不可验证，无法确认目标时长体验达标；不影响 AC2（手动初始化写库）与 AC3（答前不泄露、服务端判分）的已验证结论，也不影响 WEB-03。
- **严重级别**：P1（验收凭据缺失，阻断 WEB-05 总判定；非代码崩溃）。依据 `qa_template.md` §3.2「需要人工凭据的 AC 凭据缺失 → FAIL（不是 BLOCKED，见 §3.5）」及 §3.5「人工凭据：凭据齐备且声明人 ≠ 开发 Agent → PASS；否则 FAIL」。

### AC2 通过

- 真实浏览器进入 `/c/:id/quiz` 点击「跳过微测，手动初始化」，手动面板 3 章；选择 `ch1=红`、`ch2=黄`、`ch3=绿` 并确认。无 `/grade` 调用（`gradeCalls=0`），POST `/api/v1/courses/:id/state` 携带 `{nodeStates:{qa5b_n1:{p:0.15,source:'manual'}, qa5b_n2:{p:0.55,source:'manual'}, qa5b_n3:{p:0.9,source:'manual'}, qa5b_n4:{p:0.9,source:'manual'}}}`。真实 Postgres 查询 `public.user_node_state` 返回 4 行 `p/source` 精确为 0.15/0.55/0.9/0.9、`manual`，`api.user_study_state.state.nodeStates` 同值；`n3` 虽受硬先修边 `n2→n3` 约束，因 `source='manual'` 按 §4.8 不施加硬先修上限，实测仍为 0.9。证据见 §六 AC2。
- 代码定位：`apps/web/src/lib/quiz.ts:8-11`（MANUAL_COLORS 0.15/0.55/0.9）、`apps/web/src/lib/quiz.ts:66-75`（`buildManualNodeStates` 写 `source:'manual'`）、`apps/web/src/views/Quiz.vue:182-193`（`confirmManual` 调 `saveState`）。

### AC3 通过

- **取题/首次加载/预置**：对真实 API 课程（3 章 9 题，其中 `qa5c_q3` 显式 `numericTolerance:0.5`，`qa5c_q5` payload 无 `numericTolerance`）调用 `GET /api/v1/courses/:id/quiz?usage=diagnostic` 返回 9 项，JSON 递归检查无 `answerKey`/`explanation`/`numericTolerance` 键，原始响应体不含这三个字段名及 `EXPL_` sentinel；数值题 q3/q5 返回体均无 `numericTolerance`，而 DB payload 中 q3 为 0.5、q5 确有省略。浏览器首次加载抓取该页面全部响应（HTML、Vite 模块、`/health`、`GET graph`、`GET quiz`）检查：JSON 响应敏感键 0 处、`EXPL_` sentinel 泄露 0 处、答前 `grade` 请求 0 次、页面文本不含「回答正确/回答错误」与解析 sentinel；客户端源码检索无 `data/presets` 引用，敏感字段命中仅测试/注释/判分后解析渲染及 mock 返回体，无答案数据预置（原文见 §六 AC3）。
- **SSE**：真实 `POST /api/v1/courses/:id/ingest` 创建 job 并向 `public.job_events` 写入 §7.2 标准 `stage`/`checkpoint`（payload `{itemsCount:9}`）/`done` 事件，真实 `GET /api/v1/jobs/:jobId/events`（Bearer）输出三帧完整 SSE，不含 `answerKey`/`explanation`/`numericTolerance`/`EXPL_`；Quiz 页面本身不建立 SSE 连接（`quizPageOpenedSse=false`）。注：S9 真实事件生产方 AGENT-08/API-02 尚未实现，见 §八。
- **数值容差与判分**：浏览器提交 ch1 答案（q1 C、q2 true、q3 `10.5`）后 3 个 `/grade` 请求体为 `{itemId:"qa5c_q1",answer:"C"}`、`{...q2,answer:"true"}`、`{...q3,answer:"10.5"}`，页面显示「回答正确」与 `EXPL_qa5c_3_SECRET`。直接 `POST /api/v1/grade` 验证：q3 显式容差 0.5，`10.5`→`{correct:true}`、`10.6`→`{correct:false}`；q5 默认容差 `max(0.01,|-200|*0.01)=2`，`-201.5`→`{correct:true}`、`-202.5`→`{correct:false}`；响应键严格为 `correct,explanation`，解析仅在判分后返回。证据见 §六 AC3。
- 代码定位：`apps/api/src/routes/courses.ts:90-103`（`projectQuizItem` 仅挑白名单字段）、`:428-458`（`GET /quiz` 投影）、`:460-479`（`/grade` 读完整 payload 后 `withDefaultNumericTolerance` → ENGINE-09）；`apps/web/src/views/Quiz.vue:342-347`（判分结果与解析仅由 `results` 渲染）；`apps/web/src/lib/quiz.ts` 不含题目数据。

## 四、复现步骤

> 环境：Windows 11 + Git Bash；Node v22.20.0；pnpm 11.1.3；Docker Desktop 已启动，`examgraph-postgres` 映射主机 `15432`；迁移已应用；端口 4273/4274/4280/4281 可用。以下命令逐字可复制执行；独立脚本在 `.tmp/workflow/qa-web03-web05/`（验收临时目录，未改动候选文件）。脚本自身启动真实 Fastify API(4280) + Vite(4273) + QA SSE 代理(4281)，用真实 Postgres(15432) 注入课程图谱/节点/9 道 quiz payload，并用 Playwright Chromium 验证；结束后清理 `qa_w*` 用户/课程并停止子进程（实测清理后 `qa users remaining 0`，端口无残留）。

```bash
cd H:/ExamGraph

# 0) 环境核对
node -v
pnpm -v
docker port examgraph-postgres

# 1) 批次附加检查（完整原文归档于 qa_reports/WEB-03-round1.md §七；本报告 §七引用）
(EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph' EXAMGRAPH_PG_TEST=1 pnpm verify > .tmp/workflow/qa-web03-web05/verify.log 2>&1; echo "EXIT=$?" > .tmp/workflow/qa-web03-web05/verify.exit)
cat .tmp/workflow/qa-web03-web05/verify.exit
pnpm schema:check > .tmp/workflow/qa-web03-web05/schema-check.log 2>&1; echo "EXIT=$?" | tee -a .tmp/workflow/qa-web03-web05/schema-check.log

# 2) 验收方独立真实栈脚本：覆盖 WEB-03 AC1–AC3 与 WEB-05 AC1–AC3（本报告只取 WEB-05 三条 CHECK 原文）
cd H:/ExamGraph && node .tmp/workflow/qa-web03-web05/qa-real.cjs 2>&1 | tee .tmp/workflow/qa-web03-web05/qa-real.log; echo "EXIT=${PIPESTATUS[0]}"

# 3) AC1 人工计时记录检索（无记录；原文见 §六 AC1）
cd H:/ExamGraph && grep -rniE "人工计时|真人试做|试做时间|human[ _-]?timing|trial[ _-]?time" --include="*.md" --include="*.json" --include="*.csv" --include="*.txt" --include="*.ts" --include="*.vue" --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=.worktrees --exclude-dir=.tmp --exclude-dir=qa_reports . ; echo "GREP_EXIT=$?"
cd H:/ExamGraph && find data docs apps/web -maxdepth 5 -type f | grep -iE "timing|trial|计时|试做" ; echo "FIND_GREP_EXIT=$?"

# 4) AC3 客户端预置/敏感字段检索（原文见 §六 AC3）
cd H:/ExamGraph && grep -rn "data/presets\|presets/" apps/web/src apps/web/e2e apps/web/index.html ; echo "GREP_EXIT=$?"
cd H:/ExamGraph && grep -rn "answerKey\|numericTolerance\|explanation" apps/web/src apps/web/e2e apps/web/index.html | head -40

# 5) 候选 Playwright e2e（补充核对，不替代独立执行；原文归档案 WEB-03 §七）
cd H:/ExamGraph/apps/web && pnpm exec playwright test > H:/ExamGraph/.tmp/workflow/qa-web03-web05/playwright-e2e.log 2>&1; echo "EXIT=$?" | tee -a H:/ExamGraph/.tmp/workflow/qa-web03-web05/playwright-e2e.log
```

**独立脚本关键实现（`H:/ExamGraph/.tmp/workflow/qa-web03-web05/qa-real.cjs`）**
- 通过真实 `POST /api/v1/courses` 为每个场景创建随机 subject 课程；直接向 Postgres 写入合法 `CourseGraph`（3 章：ch1/ch2/ch3；节点 `qa5x_n1..n4`，含硬先修边 n2→n3）、`public.nodes`、9 条 `public.quiz_items` + `api.quiz_payloads`（每章 3 题：ch1 single/true_false/numeric(显式 tol 0.5)、ch2 single/numeric(无 tol，答案 -200)/single、ch3 single/true_false/single；每条 explanation 含唯一 `EXPL_*_SECRET` sentinel）。
- Playwright 浏览器 `addInitScript` 写入 localStorage subject；QA 传输层将 `/api/*` fetch 直连 4281 代理（保持请求/响应契约，仅用于断开 SSE 重连与捕获）；AC1 自动填写全部 9 题并点击完成；AC2 点击跳过并逐章选红/黄/绿后确认；AC3 抓取首次加载全部响应与 body 文本，提交第一章后校验 UI 判分与解析，并直接调用 `/grade` 覆盖显式/默认容差边界；另用真实 `/ingest` + `job_events` + SSE 端点核对标准事件流。
- 真实 DB 读回 `public.user_node_state`、`api.user_study_state`、`api.quiz_payloads` 验证落库与容差字段。

**复现稳定性**：每次必现。脚本连续多次运行，全部 6 项 CHECK 均为 PASS（退出码 0）；“人工计时记录缺失”在每次检索中同样可复现（仅 `feature_list.json:1178` 规范文本命中，无记录文件）。

**最小复现数据**：
- 3 章 9 题夹具；章节 ID `ch1/ch2/ch3`；节点 `qa5x_n1..n4`；q1(C)/q2(true)/q3(numeric 10, tol 0.5)/q4(B)/q5(numeric -200, 无 tol)/q6(A)/q7(A)/q8(false)/q9(D)。
- AC2 颜色：ch1 红、ch2 黄、ch3 绿，期望 p=0.15/0.55/0.90，`source='manual'`。
- 环境变量：`EXAMGRAPH_TEST_DATABASE_URL=postgresql://examgraph:examgraph_dev@localhost:15432/examgraph`、`EXAMGRAPH_PG_TEST=1`（仅用于批次 verify）。

## 五、解决方案

**修复方案 A（推荐：按模板 §3.5 拆分 AC1 并补真实人工计时凭据；代码无需修复）**
- 改动文件（需负责人裁决，验收方不修改）：`feature_list.json`（WEB-05 AC1 拆为 AC1a「每章 2–3 题 + 完整提交流程/ENGINE-08 写入」机器可判，与 AC1b「代表性真人试做 3–5 分钟」人工凭据可判；按 `qa_template.md` §3.5 分别判定）；可选新增 `data/reports/web05-human-trial-2026-12-18.md`（人工计时记录，规范/报告外单独存档）。
- 改动内容：
  1. 由非开发 Agent 的真人参与者（至少 1 名，建议 3 名取中位数）在未查看答案/解析的前提下，用真实浏览器完成同一门三章 9 题课程的完整微测流程，记录进入 `/c/:id/quiz` 到点击「完成微测并初始化掌握度」的起止时间、各章耗时/总耗时、提交结果；
  2. 记录必须含声明人（≠ 开发 Agent）、声明日期、声明原文（含「试做前未打开答案/解析」等声明），不得由开发 Agent 代写，不得以 `qa-real.cjs`/Playwright 自动化耗时（本轮 00:02）或 UI `00:00→00:01` 计时器读数冒充；
  3. 按负责人设定的代表性要求（如总时长落在 3–5 分钟）判定 AC1b；若不要求人工证据，则需负责人裁决修订 AC1 删除人工计时记录要求；
  4. 若负责人要求页面提供可导出的试做计时记录，则另增前端功能（改 `apps/web/src/views/Quiz.vue` / `apps/web/src/lib/quiz.ts` 及对应测试），但当前 AC1 的题数与流程代码本身已通过，无需为此改代码。
- 关键代码/数据：无需修改 `Quiz.vue` / `lib/quiz.ts` 现有实现；人工计时记录建议文件格式：
  ```json
  {
    "participant": "声明人标识（非开发 Agent）",
    "declaredAt": "2026-12-18",
    "statement": "本人在试做前未打开答案/解析；自进入 /c/:id/quiz 至点击完成微测并初始化掌握度，总耗时 X 分 Y 秒。",
    "chapterTimesSeconds": { "ch1": 0, "ch2": 0, "ch3": 0 },
    "totalSeconds": 0
  }
  ```
- 回归风险：仅补验收凭据/拆 AC 不改运行时；若后续改 `Quiz.vue`/`lib/quiz.ts` 或 `feature_list.json` 后需同步导出/校验。
- 预计工作量：补真实人工试做与记录归档约 0.5–1 小时；拆 AC 文档约 15 分钟。
- **验收复跑清单**（修复后需重新执行的 AC）：WEB-05 AC1（如需代码改动同时复跑 AC2、AC3）、`pnpm verify`、`pnpm schema:check`、Playwright e2e；WEB-03 AC1–AC3（共享 state/API 回归）。

## 六、证据附录

> 以下命令均为验收方在本轮亲自执行；输出为终端原文，未改写。完整日志：`.tmp/workflow/qa-web03-web05/qa-real.log`（本轮 6 项 CHECK 全部 PASS，命令退出码 `EXIT=0`）；检索日志：`.tmp/workflow/qa-web03-web05/timing-evidence.log`、`.tmp/workflow/qa-web03-web05/preset-evidence.log`。

### AC1

**执行命令**

```bash
cd H:/ExamGraph && node .tmp/workflow/qa-web03-web05/qa-real.cjs 2>&1 | tee .tmp/workflow/qa-web03-web05/qa-real.log; echo "EXIT=${PIPESTATUS[0]}"
```

**真实输出**（该次运行中与 AC1 对应的原始 CHECK 行；`automatedFlowElapsed` 仅表示自动化流程耗时，非真人试做时间）

```text
CHECK web05_ac1_chapter_counts_and_full_submission: PASS :: {"courseId":"c_7dc7148b-e69f-4cda-8c53-ba503e4dea1a","subject":"qa_w05a_mxssgdgz","groups":[{"chapterId":"ch1","count":"3","text":"第一章 基础3 题"},{"chapterId":"ch2","count":"3","text":"第二章 进阶3 题"},{"chapterId":"ch3","count":"3","text":"第三章 综合3 题"}],"initial":{"groups":[{"chapterId":"ch1","count":"3","text":"第一章 基础3 题"},{"chapterId":"ch2","count":"3","text":"第二章 进阶3 题"},{"chapterId":"ch3","count":"3","text":"第三章 综合3 题"}],"groupCount":3,"renderedChapterQuestions":3,"progressNow":"0","progressMax":"9","remaining":"剩余 9 题","chapterTitle":"第一章 基础","timer":"00:00","submitDisabled":true},"timerAfter1s":"00:01","afterCh1":{"progressNow":"3","remaining":"剩余 6 题","gradeResults":["回答正确EXPL_qa5a_1_SECRET","回答正确EXPL_qa5a_2_SECRET","回答正确EXPL_qa5a_3_SECRET"],"gradeRequests":3},"afterAllChapters":{"progressNow":"9","remaining":"剩余 0 题","gradeRequests":9},"completed":{"completeText":"微测完成 已按 ENGINE-08 初始化并写入 4 个节点的掌握度； 总用时 00:02。 进入今日计划","elapsed":"00:02","gradeRequests":[{"itemId":"qa5a_q1","answer":"C"},{"itemId":"qa5a_q2","answer":"true"},{"itemId":"qa5a_q3","answer":"10"},{"itemId":"qa5a_q4","answer":"B"},{"itemId":"qa5a_q5","answer":"-200"},{"itemId":"qa5a_q6","answer":"A"},{"itemId":"qa5a_q7","answer":"A"},{"itemId":"qa5a_q8","answer":"false"},{"itemId":"qa5a_q9","answer":"D"}]},"dbNodeRows":[{"node_id":"qa5a_n1","p":0.72,"source":"quiz"},{"node_id":"qa5a_n2","p":0.72,"source":"quiz"},{"node_id":"qa5a_n3","p":0.72,"source":"quiz"},{"node_id":"qa5a_n4","p":0.51,"source":"default"}],"dbNodeStates":{"qa5a_n1":{"p":0.72,"source":"quiz","updatedAt":"2026-12-18T09:31:21.713Z"},"qa5a_n2":{"p":0.72,"source":"quiz","updatedAt":"2026-12-18T09:31:21.713Z"},"qa5a_n3":{"p":0.72,"source":"quiz","updatedAt":"2026-12-18T09:31:21.713Z"},"qa5a_n4":{"p":0.51,"source":"default","updatedAt":"2026-12-18T09:31:21.713Z"}},"pageErrors":[],"automatedFlowElapsed":"00:02"}
```

**人工计时记录检索命令与真实输出**

```bash
cd H:/ExamGraph && grep -rniE "人工计时|真人试做|试做时间|human[ _-]?timing|trial[ _-]?time" --include="*.md" --include="*.json" --include="*.csv" --include="*.txt" --include="*.ts" --include="*.vue" --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=.worktrees --exclude-dir=.tmp --exclude-dir=qa_reports . ; echo "GREP_EXIT=$?"
cd H:/ExamGraph && find data docs apps/web -maxdepth 5 -type f | grep -iE "timing|trial|计时|试做" ; echo "FIND_GREP_EXIT=$?"
```

```text
$ grep -rniE "人工计时|真人试做|试做时间|human[ _-]?timing|trial[ _-]?time" --include="*.md" --include="*.json" --include="*.csv" --include="*.txt" --include="*.ts" --include="*.vue" --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=.worktrees --exclude-dir=.tmp --exclude-dir=qa_reports .
./feature_list.json:1178:        { "id": "AC1", "criterion": "每章 2–3 道微测题，目标作答时长 3–5 分钟", "check": "对三章共 9 题的课程统计各章数量，记录代表性真人试做时间；自动填写只检查流程", "evidence": "各章题数、完整提交和人工计时记录" },
GREP_EXIT=0
$ find data docs apps/web -maxdepth 5 -type f | grep -iE "timing|trial|计时|试做"
FIND_GREP_EXIT=1
```

**判定**：FAIL（题数 3/3/3 与完整提交流程均通过，但缺少「人工计时记录」这一 AC 必需证据；目标作答时长 3–5 分钟无法由真人计时凭据验证，按模板 §3.2/§3.5 判 FAIL。自动化流程耗时 `00:02` 与 UI 计时器读数不冒充真人试做时间。）

### AC2

**执行命令**

```bash
cd H:/ExamGraph && node .tmp/workflow/qa-web03-web05/qa-real.cjs 2>&1 | tee .tmp/workflow/qa-web03-web05/qa-real.log; echo "EXIT=${PIPESTATUS[0]}"
```

**真实输出**（该次运行中与 AC2 对应的原始 CHECK 行）

```text
CHECK web05_ac2_manual_skip_writes_db: PASS :: {"courseId":"c_62c4612b-f3f6-4d68-a1d9-7b10a7c66288","subject":"qa_w05b_mxssgdgz","chapterCount":3,"gradeCalls":0,"savedText":"已写入手动初始化（source=manual）。","statePosts":[{"nodeStates":{"qa5b_n1":{"p":0.15,"source":"manual","updatedAt":"2026-12-18T09:31:22.663Z"},"qa5b_n2":{"p":0.55,"source":"manual","updatedAt":"2026-12-18T09:31:22.663Z"},"qa5b_n3":{"p":0.9,"source":"manual","updatedAt":"2026-12-18T09:31:22.663Z"},"qa5b_n4":{"p":0.9,"source":"manual","updatedAt":"2026-12-18T09:31:22.663Z"}}}],"dbUserNodeState":[{"node_id":"qa5b_n1","p":0.15,"source":"manual"},{"node_id":"qa5b_n2","p":0.55,"source":"manual"},{"node_id":"qa5b_n3","p":0.9,"source":"manual"},{"node_id":"qa5b_n4","p":0.9,"source":"manual"}],"dbApiNodeStates":{"qa5b_n1":{"p":0.15,"source":"manual","updatedAt":"2026-12-18T09:31:22.663Z"},"qa5b_n2":{"p":0.55,"source":"manual","updatedAt":"2026-12-18T09:31:22.663Z"},"qa5b_n3":{"p":0.9,"source":"manual","updatedAt":"2026-12-18T09:31:22.663Z"},"qa5b_n4":{"p":0.9,"source":"manual","updatedAt":"2026-12-18T09:31:22.663Z"}},"pageErrors":[]}
```

**判定**：PASS（手动选红/黄/绿后真实 Postgres `public.user_node_state` 与 `api.user_study_state` 均为 p=0.15/0.55/0.90/0.90、`source='manual'`，未调用 `/grade`）

### AC3

**执行命令**

```bash
cd H:/ExamGraph && node .tmp/workflow/qa-web03-web05/qa-real.cjs 2>&1 | tee .tmp/workflow/qa-web03-web05/qa-real.log; echo "EXIT=${PIPESTATUS[0]}"
```

**真实输出**（该次运行中与 AC3 对应的原始 CHECK 行）

```text
CHECK web05_ac3_no_answer_leak_and_numeric_tolerance_grade: PASS :: {"courseId":"c_871b6194-0900-4ce7-a4c8-a6f136704a18","subject":"qa_w05c_mxssgdgz","quizStatus":200,"quizItemIds":["qa5c_q1","qa5c_q2","qa5c_q3","qa5c_q4","qa5c_q5","qa5c_q6","qa5c_q7","qa5c_q8","qa5c_q9"],"sensitiveKeys":[],"rawForbidden":[],"quizQ3":{"id":"qa5c_q3","courseId":"c_871b6194-0900-4ce7-a4c8-a6f136704a18","chapterId":"ch1","nodeId":"qa5c_n1","qtype":"numeric_fill","stem":"题干 qa5c 第 3 题","evidence":[{"docId":"d_1","page":1,"blocks":["b1"]}],"trustTier":"human_verified","usage":"diagnostic"},"quizQ5":{"id":"qa5c_q5","courseId":"c_871b6194-0900-4ce7-a4c8-a6f136704a18","chapterId":"ch2","nodeId":"qa5c_n2","qtype":"numeric_fill","stem":"题干 qa5c 第 5 题","evidence":[{"docId":"d_1","page":1,"blocks":["b1"]}],"trustTier":"human_verified","usage":"diagnostic"},"dbQ3Tolerance":0.5,"dbQ5HasTolerance":false,"sse":{"jobId":"j_9350c57d-d83b-40c1-861d-f7cdb1904536","status":200,"forbidden":[],"text":"event: stage\nid: 1\ndata: {\"stage\":\"S9\",\"status\":\"running\",\"progress\":0.5}\n\nevent: checkpoint\nid: 2\ndata: {\"stage\":\"S9\",\"usage\":{\"prompt\":1000,\"completion\":500},\"payload\":{\"itemsCount\":9}}\n\nevent: done\nid: 3\ndata: {\"courseId\":\"c_871b6194-0900-4ce7-a4c8-a6f136704a18\",\"cost\":{\"chars\":200,\"tokens\":1500},\"stats\":{}}\n\n"},"initialLoad":{"urls":["http://127.0.0.1:4273/c/c_871b6194-0900-4ce7-a4c8-a6f136704a18/quiz","http://127.0.0.1:4273/src/main.ts","http://127.0.0.1:4273/@vite/client","http://127.0.0.1:4273/node_modules/.vite/deps/vue.js?v=d30f6ce0","http://127.0.0.1:4273/src/App.vue","http://127.0.0.1:4273/src/router/index.ts","http://127.0.0.1:4273/src/stores/ui.ts","http://127.0.0.1:4273/@fs/H:/ExamGraph/node_modules/.pnpm/vite@8.4.1_@types+node@22.20.7_esbuild@0.28.2_tsx@4.23.15/node_modules/vite/dist/client/env.mjs","http://127.0.0.1:4273/src/api/client.ts","http://127.0.0.1:4273/node_modules/.vite/deps/pinia.js?v=d30f6ce0","http://127.0.0.1:4273/node_modules/.vite/deps/vue.runtime.esm-bundler-DUYX15Q0.js?v=d30f6ce0","http://127.0.0.1:4273/src/App.vue?vue&type=style&index=0&scoped=7a7a37b1&lang.css","http://127.0.0.1:4273/src/components/ToastOutlet.vue","http://127.0.0.1:4273/src/theme.ts","http://127.0.0.1:4273/@id/__x00__plugin-vue:export-helper","http://127.0.0.1:4273/node_modules/.vite/deps/vue-router.js?v=d30f6ce0","http://127.0.0.1:4273/src/views/EvalView.vue","http://127.0.0.1:4273/src/views/GraphView.vue","http://127.0.0.1:4273/src/views/HomeView.vue","http://127.0.0.1:4273/src/views/LearnView.vue","http://127.0.0.1:4273/src/views/ListView.vue","http://127.0.0.1:4273/src/views/PlanView.vue","http://127.0.0.1:4273/src/views/SettingsView.vue","http://127.0.0.1:4273/src/views/ImportProgress.vue","http://127.0.0.1:4273/src/views/CourseNew.vue","http://127.0.0.1:4273/src/api/errors.ts","http://127.0.0.1:4273/src/api/sse.ts","http://127.0.0.1:4273/src/settings.ts","http://127.0.0.1:4273/src/views/Setup.vue","http://127.0.0.1:4273/src/views/Quiz.vue","http://127.0.0.1:4273/src/components/RoutePanel.vue","http://127.0.0.1:4273/src/lib/uploads.ts","http://127.0.0.1:4273/@fs/H:/ExamGraph/packages/schema/src/index.ts","http://127.0.0.1:4273/src/views/HomeView.vue?vue&type=style&index=0&scoped=b4e148ca&lang.css","http://127.0.0.1:4273/src/views/ImportProgress.vue?vue&type=style&index=0&scoped=771b3238&lang.css","http://127.0.0.1:4273/src/lib/import-progress.ts","http://127.0.0.1:4273/src/components/UploadDropzone.vue","http://127.0.0.1:4273/src/views/CourseNew.vue?vue&type=style&index=0&scoped=d7898a55&lang.css","http://127.0.0.1:4273/src/views/Quiz.vue?vue&type=style&index=0&scoped=3d70d6e2&lang.css","http://127.0.0.1:4273/@fs/H:/ExamGraph/packages/engine/src/index.ts","http://127.0.0.1:4273/src/views/Setup.vue?vue&type=style&index=0&scoped=bb3a9f64&lang.css","http://127.0.0.1:4273/src/lib/quiz.ts","http://127.0.0.1:4273/node_modules/.vite/deps/dist-Fmf0Y8zg.js?v=d30f6ce0","http://127.0.0.1:4273/@fs/H:/ExamGraph/packages/schema/src/doc.ts","http://127.0.0.1:4273/@fs/H:/ExamGraph/packages/schema/src/lecture.ts","http://127.0.0.1:4273/@fs/H:/ExamGraph/packages/schema/src/quiz.ts","http://127.0.0.1:4273/@fs/H:/ExamGraph/packages/schema/src/audio.ts","http://127.0.0.1:4273/@fs/H:/ExamGraph/packages/engine/src/cycle.ts","http://127.0.0.1:4273/@fs/H:/ExamGraph/packages/schema/src/course.ts","http://127.0.0.1:4273/@fs/H:/ExamGraph/packages/schema/src/registry.ts","http://127.0.0.1:4273/@fs/H:/ExamGraph/packages/engine/src/greedy.ts","http://127.0.0.1:4273/@fs/H:/ExamGraph/packages/engine/src/closure.ts","http://127.0.0.1:4273/@fs/H:/ExamGraph/packages/schema/src/diagram.ts","http://127.0.0.1:4273/src/components/UploadDropzone.vue?vue&type=style&index=0&scoped=20446d07&lang.css","http://127.0.0.1:4273/@fs/H:/ExamGraph/packages/engine/src/effective-graph.ts","http://127.0.0.1:4273/@fs/H:/ExamGraph/packages/engine/src/weights.ts","http://127.0.0.1:4273/@fs/H:/ExamGraph/packages/engine/src/pack.ts","http://127.0.0.1:4273/@fs/H:/ExamGraph/packages/engine/src/session.ts","http://127.0.0.1:4273/@fs/H:/ExamGraph/packages/schema/src/plan.ts","http://127.0.0.1:4273/@fs/H:/ExamGraph/packages/schema/src/user.ts","http://127.0.0.1:4273/@fs/H:/ExamGraph/packages/engine/src/duration.ts","http://127.0.0.1:4273/@fs/H:/ExamGraph/packages/engine/src/confusion.ts","http://127.0.0.1:4273/@fs/H:/ExamGraph/packages/engine/src/grade.ts","http://127.0.0.1:4273/@fs/H:/ExamGraph/packages/engine/src/mastery.ts","http://127.0.0.1:4273/@fs/H:/ExamGraph/packages/engine/src/tiers.ts","http://127.0.0.1:4273/@fs/H:/ExamGraph/packages/engine/src/design.ts","http://127.0.0.1:4273/@fs/H:/ExamGraph/packages/engine/src/sensitivity.ts","http://127.0.0.1:4273/node_modules/.vite/deps/zod.js?v=d30f6ce0","http://127.0.0.1:4273/node_modules/.vite/deps/naive-ui.js?v=d30f6ce0","http://127.0.0.1:4273/health","http://127.0.0.1:4281/api/v1/courses/c_871b6194-0900-4ce7-a4c8-a6f136704a18/graph","http://127.0.0.1:4281/api/v1/courses/c_871b6194-0900-4ce7-a4c8-a6f136704a18/quiz?usage=diagnostic"],"jsonResponseCount":3,"sensitiveKeys":[],"sentinelLeaks":[],"bodySentinel":false,"bodyHasResult":false,"preAnswerGradeRequests":0,"quizPageOpenedSse":false},"afterGrade":{"results":["回答正确EXPL_qa5c_1_SECRET","回答正确EXPL_qa5c_2_SECRET","回答正确EXPL_qa5c_3_SECRET"],"gradeRequests":[{"itemId":"qa5c_q1","answer":"C"},{"itemId":"qa5c_q2","answer":"true"},{"itemId":"qa5c_q3","answer":"10.5"}]},"gradeDirect":{"gradeQ3In":{"status":200,"body":{"correct":true,"explanation":"EXPL_qa5c_3_SECRET"},"text":"{\"correct\":true,\"explanation\":\"EXPL_qa5c_3_SECRET\"}"},"gradeQ3Out":{"status":200,"body":{"correct":false,"explanation":"EXPL_qa5c_3_SECRET"},"text":"{\"correct\":false,\"explanation\":\"EXPL_qa5c_3_SECRET\"}"},"gradeQ5In":{"status":200,"body":{"correct":true,"explanation":"EXPL_qa5c_5_SECRET"},"text":"{\"correct\":true,\"explanation\":\"EXPL_qa5c_5_SECRET\"}"},"gradeQ5Out":{"status":200,"body":{"correct":false,"explanation":"EXPL_qa5c_5_SECRET"},"text":"{\"correct\":false,\"explanation\":\"EXPL_qa5c_5_SECRET\"}"},"gradeKeysOk":true},"pageErrors":[]}
```

**客户端预置/敏感字段检索命令与真实输出**

```bash
cd H:/ExamGraph && grep -rn "data/presets\|presets/" apps/web/src apps/web/e2e apps/web/index.html ; echo "GREP_EXIT=$?"
cd H:/ExamGraph && grep -rn "answerKey\|numericTolerance\|explanation" apps/web/src apps/web/e2e apps/web/index.html | head -40
```

```text
$ grep -rn "data/presets\|presets/" apps/web/src apps/web/e2e apps/web/index.html
GREP_EXIT=1
$ grep -rn "answerKey\|numericTolerance\|explanation" apps/web/src apps/web/e2e apps/web/index.html | head -40
apps/web/src/api/client.test.ts:424:        return jsonResponse({ correct: true, explanation: '因为 1+1=2' });
apps/web/src/api/client.test.ts:429:      explanation: '因为 1+1=2',
apps/web/src/api/client.ts:56:/** WEB-05：`GET /courses/:id/quiz` 的答前投影（不含 answerKey/explanation/numericTolerance） */
apps/web/src/api/client.ts:78:  explanation: string;
apps/web/src/testing/fake-api.ts:67:    grade: vi.fn(async () => ({ correct: true, explanation: '解析' })),
apps/web/src/views/Quiz.test.ts:158:      return { correct: CORRECT[itemId] ?? false, explanation: `解析-${itemId}` };
apps/web/src/views/Quiz.test.ts:300:      explanation: `解析-${itemId}`,
apps/web/src/views/Quiz.test.ts:311:    expect(before).not.toContain('answerKey');
apps/web/src/views/Quiz.test.ts:312:    expect(before).not.toContain('numericTolerance');
apps/web/src/views/Quiz.test.ts:313:    expect(before).not.toContain('explanation');
apps/web/src/views/Quiz.vue:346:          <p data-testid="grade-explanation">{{ results[item.id]?.explanation }}</p>
apps/web/src/views/Setup.vue:195:          data-testid="target-explanation"
apps/web/e2e/mock-api-server.mjs:244:      explanation: `解析-${itemId}`,
apps/web/e2e/web03-web05.spec.ts:60:    expect(item).not.toHaveProperty('answerKey');
apps/web/e2e/web03-web05.spec.ts:61:    expect(item).not.toHaveProperty('explanation');
apps/web/e2e/web03-web05.spec.ts:62:    expect(item).not.toHaveProperty('numericTolerance');
apps/web/e2e/web03-web05.spec.ts:90:  await expect(page.getByTestId('grade-explanation').first()).toContainText('解析-');
```

**判定**：PASS（首次加载/取题/真实 SSE/客户端预置检索均无三种敏感字段或等价答案提示；q3 显式容差 0.5 与 q5 默认容差 2 的 `/grade` 边界均正确；判分后浏览器显示正确性与解析）

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify`（含 PG 集成门控） | PASS | 同基线报告 `qa_reports/WEB-03-round1.md` §七：退出码 0，lint/typecheck/test/check:boundaries/check:strict 正反例全部通过，完整原文归档于该节。 |
| `pnpm schema:check` | PASS | 同基线报告 `qa_reports/WEB-03-round1.md` §七：32/32 schema 一致，退出码 0，完整原文归档于该节。 |
| 本 feature 的公开契约 | PASS | 对照获批范围：无 `packages/schema` 字段、API 路径或包导出变更；`apps/web` 仅调用既有契约 `GET /courses/:id/graph`、`GET /courses/:id/quiz?usage=diagnostic`、`POST /grade`、`POST /courses/:id/state`；`QuizQuestionProjection` 客户端类型仅含答前字段（`apps/web/src/api/client.ts:56-70`）；`apps/web/package.json` 新增 `@examgraph/engine: workspace:*` 为仓内既有包链接（无新增外部运行时依赖，lockfile 仅 workspace link）。 |
| 无密钥入库 | PASS | 同基线报告 `qa_reports/WEB-03-round1.md` §七：diff/untracked 扫描均 `NO_SECRET_MATCHES`；`.env.local` 被 `.gitignore:11` 忽略。 |
| ADR-3 包边界 | PASS | 同基线报告 `qa_reports/WEB-03-round1.md` §七：verify 中 88 个文件 0 处违规。 |

## 八、规格疑问

- **AC1 人工凭据未拆分 / 记录缺失**：`feature_list.json:1178` 的 AC1 将机器可判项（三章题数、完整提交）与不可机器判的人工项（代表性真人试做时间）合并在同一 AC 和同一 evidence 中；按 `qa_template.md` §3.5 应拆分为「规范/流程完备性（机器可判）」与「人工凭据（声明人/日期/声明原文）」两条分别判定。当前无任何人工计时记录文件，故按 §3.2/§3.5 判 FAIL。建议负责人裁决：补真实人工试做计时记录（非开发 Agent 声明）后复验，或拆分 AC1 后分别验收。
- **题量约束归属与现有预置数据不一致（非阻塞观察）**：AC1 要求「每章 2–3 道微测题」，当前 `WEB-05` 仅把 `/quiz?usage=diagnostic` 返回的题按章分组展示，本身不做题量筛选；仓内现有预置 `data/presets/tcpip-routing-2026/quiz.json` 的 diagnostic 题按章为 `{ch1-general-routing:7, ch2-tcpip-addressing:3}`（2 章），`data/presets/public-health-surveillance/quiz.json` 为 `{ch1-surveillance:4}`（1 章），均不满足每章 2–3 题。S9 出题生产方 AGENT-08 尚未实现。建议明确「每章 2–3 题」由 S9/题库生成或 WEB-05 展示筛选哪一侧保证，并同步预置题数据；本轮按 AC1 `check` 指定的三章共 9 题夹具（3/3/3）完成统计与流程验证。
- **SSE 与未来 S9 出题（非阻塞备注）**：本轮在真实 API 上以 §7.2 标准事件验证 SSE 不携带敏感字段且 Quiz 页不建立 SSE 连接；由于 AGENT-08（S9）与 API-02 的真实管线事件尚未实现，且 API `checkpoint` 事件 schema 为 looseObject（`apps/api/src/sse.ts` 的 `JOB_EVENT_SCHEMAS.checkpoint`），后续 S9 若在 `checkpoint.payload` 写入完整 `QuizItem` 需由生产方投影去除 `answerKey`/`explanation`/`numericTolerance`，并在该批次复验 WEB-05 AC3。
- **前端模块图备注（非阻塞观察）**：首次加载抓包显示 Vite 开发模式因 `Quiz.vue` 从 `@examgraph/engine` 桶入口导入 `initializeFromQuiz`，浏览器模块图加载了 `packages/engine/src/grade.ts` 源码（含公开的判分与默认容差公式）；其中不含任何题目答案/解析/容差数值，不构成 AC3 泄露。若需收敛客户端代码体积/暴露面，可后续考虑改为子路径导出（涉及包导出需负责人裁决）。

## 九、结论摘要（不超过 5 行）

WEB-05 round 1 总判定 FAIL：AC2（手动跳过写 DB p=0.15/0.55/0.90 source=manual）与 AC3（答前不泄露、显式/默认容差判分与判分后解析）均 PASS；AC1 的每章 3/3/3 题与完整提交/ENGINE-08 初始化通过，但缺少 `qa_template.md` §3.2/§3.5 与 AC evidence 要求的人工计时记录，无法证明目标 3–5 分钟，按规则判 FAIL（非 BLOCKED）。批次附加检查（verify/schema/边界/契约/无密钥）全 PASS。下一步需负责人裁决拆分 AC1 或由非开发声明人补真实人工计时记录后开 round 2；未发现影响 WEB-03 的失败或阻塞。
