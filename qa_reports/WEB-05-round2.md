# 验收报告 · WEB-05

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | WEB-05 |
| feature_title | 微测页：每章 2–3 题，3–5 分钟完成，进度条，可跳过并手动初始化 |
| 轮次 | round 2 |
| **本期项目进展日期** | **2026-12-18 / T7** |
| 报告生成时间 | 2026-12-18 19:15 |
| 代码基线 | dev 分支 `git rev-parse HEAD` = `a1f4af84ab144300e08dcfe72cafd3629c9fb231` + 工作区待提交变更；`git status --porcelain` 22 行 = 原 19 项候选变更（8 修改、2 删除、9 未跟踪）+ 新增 `data/reports/web05-human-trial-2026-12-18.md` + `qa_reports/WEB-03-round1.md` + `qa_reports/WEB-05-round1.md`；候选源码/测试 mtime 为 17:13–17:21（早于 round 1 报告 17:33），与 round 1 基线一致；验收方只写本报告与 `.tmp/workflow/qa-web05-r2/` 临时脚本/日志，未修改任何候选源码、测试断言、规格或人工记录 |
| 验收方 | QA-WEB05-R2（独立验收子代理，全新上下文，未参与实现，未参与 round 1 验收） |
| 判定 | **FAIL** |

## 二、验收结果

**总判定：`FAIL`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | FAIL | 机器可判部分 PASS（三章题数 3/3/3、一次一屏、进度/剩余题数、9 次 `POST /api/v1/grade`、ENGINE-08 写入 DB：n1–n3=0.72 `quiz`、n4=0.51 `default`、计时器 00:00→00:01）；但人工计时记录各章耗时 43s+1m1s+1m1s=**2m45s** 与总耗时 **3m45s**/UI 读数 3:45 相差 **60 秒**，记录内部自相矛盾，无法确认目标作答时长 3–5 分钟 → FAIL（§六 AC1）。 |
| AC2 | PASS | 跳过微测手动选 ch1 红 / ch2 黄 / ch3 绿并确认，0 次 `/grade`；真实 Postgres `public.user_node_state` 与 `api.user_study_state` 均为 n1/n2/n3/n4 = 0.15/0.55/0.90/0.90、`source='manual'`（§六 AC2）。 |
| AC3 | PASS | `GET /quiz` 投影、首次加载全部 JSON 响应、真实 SSE、客户端源码/预置检索均无 `answerKey`/`explanation`/`numericTolerance` 或 `EXPL_` sentinel；q3 显式容差 0.5 与 q5 默认容差 2（key=-200）经 `/grade` 边界判分正确；判分后 UI 显示正确性与解析（§六 AC3）。 |

> 总判定规则：全部 AC 为 PASS 且附加检查全过 → `PASS`；任一 AC 为 FAIL → `FAIL`。本轮 AC2/AC3 与批次附加检查全 PASS；AC1 因人工计时记录内部不一致判 FAIL。

## 三、通过 / 失败原因

### AC1 失败（人工计时凭据自相矛盾；机器可判部分通过）

- **期望**：`feature_list.json:1178` AC1 要求对三章共 9 题的课程统计各章 2–3 题并记录代表性真人试做时间，证明「目标作答时长 3–5 分钟」；按 `qa_template.md` §3.5，人工凭据须凭据齐备且声明人 ≠ 开发 Agent，且各章耗时与总耗时、记录与实测环境之间应一致。
- **实际**：
  - 机器部分（独立脚本 `web05_ac1_counts_submission_db_timer: PASS`）：三章题数 `3/3/3`（共 9 题）、一次一屏（`chapter-screen` 1 个、当前章 `quiz-question` 3 道）、进度 `0→3→9`、剩余 `剩余 9 题→剩余 6 题→剩余 0 题`、提交 9 次 `POST /api/v1/grade`（`{itemId,answer}` 与输入逐项一致）、完成后 `POST /api/v1/courses/:id/state`，真实 DB `public.user_node_state` 与 `api.user_study_state` 均为 `qa5a_n1/n2/n3={p:0.72,source:'quiz'}`、`qa5a_n4={p:0.51,source:'default'}`；UI 计时器 `00:00→00:01`；`pageErrors=[]`。
  - 人工计时记录 `data/reports/web05-human-trial-2026-12-18.md`（mtime 2026-12-18 19:08）：第 3 行声明人 `GLQ(人工)`、第 4 行声明日期 `2026-12-18`、第 6–7 行声明原文「本人在试做前未打开答案/解析；自进入 http://127.0.0.1:4273/c/demo/quiz 至点击“完成微测并初始化掌握度”，总耗时 3 分 45 秒。」、第 8 行各章题数 `ch1=3, ch2=3, ch3=3`、第 10 行总耗时 `3m45s`、第 11 行 UI 计时器读数 `3:45`、第 12 行「9道题完成，并成功提交」。声明人标注为人工（项目负责人/仓主，非开发 Agent），声明人/日期/原文/题数形式齐备；`/c/demo/quiz` 环境经实测可在候选 Vite + `apps/web/e2e/mock-api-server.mjs` 下复现 3 章 3/3/3 九题、9 次 `/grade` 与 1 次 `/api/v1/courses/demo/state`（真实 Postgres 无 `demo` 课程，见证据）。
  - **不一致**：第 9 行 `各章耗时：ch1=43s, ch2=1m1s, ch3=1m1s` → `43+61+61 = 165 秒 = 2m45s`；第 7/10/11 行的总耗时/UI 读数为 `3 分 45 秒` / `3m45s` / `3:45`（225 秒）。各章之和比总耗时少 **60 秒**（`differenceSeconds: 60`，`consistent: false`），记录未说明这 60 秒来源（例如章间停顿或 ch1 可能为 `1m43s`）。若以各章之和为准，实际作答时长 2m45s **低于** AC 的 3–5 分钟下限；若以总耗时/UI 读数为准，则 3m45s 在区间内——同一凭据导出相反结论。
- **定位**：`data/reports/web05-human-trial-2026-12-18.md:9`（各章耗时）相对 `:7`（声明原文总耗时）、`:10`（总耗时）、`:11`（UI 计时器读数）；`feature_list.json:1178`（AC1 evidence 含「人工计时记录」）。
- **影响范围**：WEB-05 AC1 的「目标作答时长 3–5 分钟」不可由该记录确定；不影响 AC2（手动初始化写库）、AC3（答前不泄露与服务端判分）及 WEB-03。补充观察：试做地址 `/c/demo/quiz` 在真实 Postgres 中无对应课程（`demo`/`c_demo` 0 行，仅 `qa-c3`/`qa-c4`），该环境仅在 e2e mock 后端下成立；记录中的「成功提交」写到 mock 内存而非真实 DB，记录未注明此环境事实。
- **严重级别**：P1（验收人工凭据缺失/自相矛盾，阻断 WEB-05 总判定；非代码崩溃）。依据 `qa_template.md` §3.2「验收方自己不确定 → FAIL，并在「规格疑问」写清不确定点」与 §3.5「人工凭据：凭据齐备且声明人 ≠ 开发 Agent → PASS；否则 FAIL」。

### AC2 通过

- 真实浏览器进入 `/c/<id>/quiz` 点击「跳过微测，手动初始化」：手动面板 3 章，逐章选择 `ch1=红`、`ch2=黄`、`ch3=绿` 后确认，页面显示「已写入手动初始化（source=manual）。」；`/grade` 调用 0 次；POST `/state` 请求体 4 节点 `{qa5b_n1:0.15, qa5b_n2:0.55, qa5b_n3:0.9, qa5b_n4:0.9}`、`source:'manual'`；真实 Postgres `public.user_node_state` 与 `api.user_study_state.state.nodeStates` 同值同源。`n3` 虽存在硬先修边 `n2→n3`（上限 0.55+0.25=0.80），因 `source='manual'` 不受硬先修上限限制，实测为 0.90（§六 AC2）。
- 代码定位：`apps/web/src/lib/quiz.ts:8-12`（MANUAL_COLORS 0.15/0.55/0.9）、`apps/web/src/lib/quiz.ts:66-76`（buildManualNodeStates 写 source:'manual'）、`apps/web/src/views/Quiz.vue:179-196`（confirmManual 调 saveState）。

### AC3 通过

- **取题/首次加载/预置**：真实 API 三章 9 题课程（q3 显式 `numericTolerance:0.5`，q5 payload 省略容差）`GET /api/v1/courses/:id/quiz?usage=diagnostic` 返回 200 与 9 项；递归检查响应 JSON 无 `answerKey`/`explanation`/`numericTolerance` 键，原始响应体不含这三字段名与 `EXPL_` sentinel；q3/q5 投影对象均不含 `numericTolerance`，而 DB `api.quiz_payloads` 中 q3=0.5、q5 无该键。浏览器首次加载抓取全部响应：3 个 JSON 响应（`/health`、`GET graph`、`GET quiz?usage=diagnostic`）敏感键 0 处、`EXPL_` sentinel 0 处、答前 `/grade` 请求 0 次、页面文本不含「回答正确/回答错误」与解析 sentinel、Quiz 页未发起 `/events` 请求。客户端检索 `data/presets|presets/` 无命中；`answerKey|numericTolerance|explanation` 命中仅测试、mock 服务、类型注释与判分后 `grade-explanation` 渲染，无答案数据预置。
- **SSE**：`POST /api/v1/courses/:id/ingest` 创建 job 并写入 §7.2 标准 `stage`/`checkpoint`（payload `{itemsCount:9}`）/`done` 到 `public.job_events`；真实 `GET /api/v1/jobs/:jobId/events` 返回 200 三帧 SSE，原文不含 `answerKey`/`explanation`/`numericTolerance`/`EXPL_`；Quiz 页不建立 SSE 连接（`quizPageOpenedSse=false`）。
- **容差与判分**：浏览器提交第一章 q1 C / q2 true / q3 `10.5` → 3 个 `POST /grade` body 逐项匹配，页面显示「回答正确」与 `EXPL_qa5c_3_SECRET`。直接 `POST /api/v1/grade`：q3 显式容差 0.5：`10.5→true`、`9.5→true`（边界）、`10.6→false`、`9.49→false`；q5 默认容差 `max(0.01,|-200|×0.01)=2`：`-201.5→true`、`-202→true`（边界含等号）、`-198→true`、`-202.01→false`；全部响应 keys 恰为 `correct,explanation`。
- 代码定位：`apps/api/src/routes/courses.ts:90-103`（projectQuizItem 白名单投影）、`:428-458`（GET /quiz 仅投影）、`:460-479`（/grade 读完整 payload → `withDefaultNumericTolerance` → ENGINE-09 `grade`）；`packages/engine/src/grade.ts:84-96`（默认容差与闭区间比较）；`apps/web/src/views/Quiz.vue:339-347`（判分后才渲染正确性与解析）。

## 四、复现步骤

> 环境：Windows 11 + Git Bash；Node v22.20.0；pnpm 11.1.3；Docker Desktop 已启动，`examgraph-postgres` 映射主机 15432；端口 4273/4274/4280/4281 可用。以下命令逐字可复制执行（工作目录 `H:/ExamGraph`）。验收方脚本存于 `.tmp/workflow/qa-web05-r2/`，真实 Fastify API(4280) + Vite(4273) + 真实 Postgres(15432) + Playwright Chromium；结束时自动清理 `qa_r2*` 用户/课程并停止子进程（实测 `leftover qa_r2 users 0`、`leftover qa_r2 courses 0`，端口 4273/4274/4280/4281 无监听）。

```bash
cd H:/ExamGraph

# 0) 环境核对
node -v
pnpm -v
docker port examgraph-postgres

# 1) 全量检查（共同基线，PG 集成门控）
EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph' EXAMGRAPH_PG_TEST=1 pnpm verify > .tmp/workflow/qa-web05-r2/verify.log 2>&1
echo "VERIFY_EXIT=$?"
pnpm schema:check > .tmp/workflow/qa-web05-r2/schema-check.log 2>&1
echo "SCHEMA_CHECK_EXIT=$?"

# 2) 人工计时记录逐字段/一致性核验（只读，不修改记录）
cat -n data/reports/web05-human-trial-2026-12-18.md
node .tmp/workflow/qa-web05-r2/check-record.cjs

# 3) 人工记录声称的试做环境 http://127.0.0.1:4273/c/demo/quiz 可行性复现
node .tmp/workflow/qa-web05-r2/check-demo-route.cjs

# 4) 真实 Postgres 检查是否存在 demo 课程
node -e "
const {Pool}=require('pg');const p=new Pool({connectionString:'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'});
(async()=>{const r=await p.query(\"select id,name from public.courses where id in ('demo','c_demo')\");console.log(JSON.stringify(r.rows));const all=await p.query('select id,name from public.courses order by created_at');console.log(JSON.stringify(all.rows));await p.end();})();
"

# 5) 验收方独立浏览器/API/DB 脚本（覆盖 WEB-05 AC1–AC3；每项输出独立 CHECK 行）
node .tmp/workflow/qa-web05-r2/qa-web05-r2.cjs > .tmp/workflow/qa-web05-r2/qa-web05-r2.log 2>&1
echo "QA_SCRIPT_EXIT=$?"
cat .tmp/workflow/qa-web05-r2/qa-web05-r2.log

# 6) 人工计时记录检索
grep -rniE "人工计时|真人试做|试做时间|human[ _-]?timing|trial[ _-]?time" --include="*.md" --include="*.json" --include="*.csv" --include="*.txt" --include="*.ts" --include="*.vue" --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=.worktrees --exclude-dir=.tmp --exclude-dir=qa_reports . ; echo "GREP_EXIT=$?"
find data docs apps/web -maxdepth 5 -type f | grep -iE "timing|trial|计时|试做" ; echo "FIND_GREP_EXIT=$?"

# 7) AC3 客户端预置/敏感字段检索
grep -rn "data/presets\|presets/" apps/web/src apps/web/e2e apps/web/index.html ; echo "GREP_EXIT=$?"
grep -rn "answerKey\|numericTolerance\|explanation" apps/web/src apps/web/e2e apps/web/index.html | head -40

# 8) 候选 Playwright e2e（补充核对，不替代独立脚本）
cd H:/ExamGraph/apps/web && pnpm exec playwright test ; echo "E2E_EXIT=$?"
```

**独立脚本 `H:/ExamGraph/.tmp/workflow/qa-web05-r2/qa-web05-r2.cjs` 要点**
- 每个 AC 单独建真实课程：`POST /api/v1/courses` 生成 `qa_r2{a,b,c}_*` subject 课程；直接向 Postgres 写合法 `CourseGraph`（3 章 ch1/ch2/ch3；节点 n1..n4，含硬边 n2→n3）、`public.nodes`、9 条 `public.quiz_items` + `api.quiz_payloads`（每章 3 题：ch1 single(C)/true_false(true)/numeric(10, tol 0.5)；ch2 single(B)/numeric(-200，无 tol)/single(A)；ch3 single(A)/true_false(false)/single(D)；每条 explanation 含唯一 `EXPL_*_SECRET` sentinel）。
- AC1 用 Playwright 走完三章、逐章提交并点击「完成微测并初始化掌握度」，记录题数/进度/剩余/计时器/9 次 `/grade` body/真实 DB 行。
- AC2 点击跳过、逐章选红/黄/绿并确认，检查 0 次 `/grade`、POST `/state` body 与 DB 两表。
- AC3 直接调 `GET /quiz`、真实 `/ingest` + `job_events` + SSE、浏览器首次加载全部响应与页面文本、提交第一章后核对 `/grade` 请求与判分后解析，再直接调 `/grade` 覆盖 q3/q5 容差边界。

**最小复现数据**
- 人工记录不一致：`data/reports/web05-human-trial-2026-12-18.md:9`「ch1=43s, ch2=1m1s, ch3=1m1s」= 165s = 2m45s vs `:10`「3m45s」= 225s（差 60s）。
- 3 章 9 题夹具：章节 `ch1/ch2/ch3`；节点 `qa5a_n1..n4`（硬边 `qa5a_n2→qa5a_n3`）；答案 q1 C / q2 true / q3 10（tol 0.5）/ q4 B / q5 -200（默认 tol 2）/ q6 A / q7 A / q8 false / q9 D。
- AC2 颜色：ch1 红、ch2 黄、ch3 绿，期望 p=0.15/0.55/0.90、`source='manual'`。
- 环境变量：`EXAMGRAPH_TEST_DATABASE_URL=postgresql://examgraph:examgraph_dev@localhost:15432/examgraph`、`EXAMGRAPH_PG_TEST=1`（仅批次 verify）。

**复现稳定性**：每次必现。独立脚本连续运行结果一致（3 个 CHECK 全 PASS，退出码 0）；记录不一致为算术事实（43+61+61=165≠225），每次必现；`/c/demo/quiz` 环境复现稳定（3/3/3、9 题、9 次 `/grade`、退出码 0）。

## 五、解决方案

**修复方案 A（推荐：由声明人本人补正人工计时记录，不改代码）**
- 改动文件：`data/reports/web05-human-trial-2026-12-18.md`（只能由声明人 GLQ 本人核对/补正；开发 Agent 与验收方均不得代写或猜测数值）。
- 改动内容：
  1. 核对第 9 行各章耗时与第 7/10/11 行总耗时/UI 读数，使「各章耗时之和 = 总耗时 = UI 计时器读数」；若存在 60 秒非分章间隔（如进入页面后读说明），单独列如「章间/前导间隔 60s」并说明起止口径（如 `43+61+61+60=225s`）；
  2. 若原始各章值 43s/1m1s/1m1s 确为真实值且总耗时应为 2m45s，则记录如实改为 2m45s——该值低于 3–5 分钟目标，需按负责人要求重新真人试做并重新计时（不得为凑 3–5 分钟而改原始数值）；若 ch1 实为 1m43s 等笔误，则由声明人更正为实际值并在记录注明更正原因；
  3. 补充注明试做实际使用的后端（当前 `/c/demo/quiz` 仅 e2e mock 后端 `127.0.0.1:4274` 成立，「成功提交」为 mock 内存 state；若非 mock 请写明真实服务与课程 ID）；
  4. 保留声明人（`GLQ(人工)`）、声明日期、声明原文（含「试做前未打开答案/解析」），保持声明人原文口吻。
- 关键数据：修正后须满足 `ch1s+ch2s+ch3s = total = UI 读数秒数`，且总耗时落在 180–300 秒（或由负责人重新明确口径）。
- 回归风险：仅改人工记录文件不改运行时；修正后需新开 round 3 由全新验收方复核记录自洽性与 AC1 机器部分（代码/测试未变则 AC2/AC3 与同基线 verify/schema 结果可沿用本轮，若重新试做或改动候选代码则复跑 AC2/AC3 与 Playwright e2e）。
- 预计工作量：声明人核对 5 分钟；独立复验 round 3 约 15 分钟（无需重做试做时）。若需重做真人试做，另约 10 分钟（9 题 3–5 分钟）。
- **验收复跑清单**（修复后需重新执行的 AC）：WEB-05 AC1（人工计时记录一致性 + 三章题数/完整提交/ENGINE-08 写入）；如重新试做或改动候选代码则同时复跑 AC2、AC3、`pnpm verify`、`pnpm schema:check`、Playwright e2e；WEB-03（共享 state/API）按需复核。

## 六、证据附录

> 以下命令均为验收方本轮亲自执行；原文粘贴，未改写。完整日志位于 `H:/ExamGraph/.tmp/workflow/qa-web05-r2/`。

### AC1

**执行命令 1（人工记录字段与数值一致性，只读）**

```bash
cd H:/ExamGraph && cat -n data/reports/web05-human-trial-2026-12-18.md && node .tmp/workflow/qa-web05-r2/check-record.cjs; echo "EXIT=$?"
```

**真实输出 1**

```text
     1	 # WEB-05 人工试做计时记录 · 2026-12-18
     2	
     3	  - 声明人：GLQ(人工)
     4	  - 声明日期：2026-12-18
     5	  - 试做环境：chrome、http://127.0.0.1:4273/c/demo/quiz
     6	  - 声明原文：本人在试做前未打开答案/解析；自进入 http://127.0.0.1:4273/c/demo/quiz
     7	      至点击“完成微测并初始化掌握度”，总耗时 3 分 45 秒。
     8	  - 各章题数：ch1=3, ch2=3, ch3=3
     9	  - 各章耗时：ch1=43s, ch2=1m1s, ch3=1m1s
    10	  - 总耗时：3m45s
    11	  - UI 计时器读数：3:45
    12	  - 提交结果：9道题完成，并成功提交
{
  "file": "H:/ExamGraph/data/reports/web05-human-trial-2026-12-18.md",
  "fields": {
    "declarant": "- 声明人：GLQ(人工)",
    "declareDate": "- 声明日期：2026-12-18",
    "environment": "- 试做环境：chrome、http://127.0.0.1:4273/c/demo/quiz",
    "statementLines": [
      {
        "line": 6,
        "text": "  - 声明原文：本人在试做前未打开答案/解析；自进入 http://127.0.0.1:4273/c/demo/quiz"
      },
      {
        "line": 7,
        "text": "      至点击“完成微测并初始化掌握度”，总耗时 3 分 45 秒。"
      }
    ],
    "chapterCounts": "- 各章题数：ch1=3, ch2=3, ch3=3",
    "chapterTimes": "- 各章耗时：ch1=43s, ch2=1m1s, ch3=1m1s",
    "totalTime": "- 总耗时：3m45s",
    "uiTimer": "- UI 计时器读数：3:45",
    "submission": "- 提交结果：9道题完成，并成功提交"
  },
  "chapterTimesSeconds": {
    "ch1": {
      "raw": "43s",
      "seconds": 43
    },
    "ch2": {
      "raw": "1m1s",
      "seconds": 61
    },
    "ch3": {
      "raw": "1m1s",
      "seconds": 61
    }
  },
  "chapterSumSeconds": 165,
  "chapterSumMMSS": "2m45s",
  "totalSeconds": 225,
  "totalMMSS": "3m45s",
  "uiTimer": "3:45",
  "differenceSeconds": 60,
  "consistent": false,
  "arithmetic": "43 + 61 + 61 = 165s = 2m45s; recorded total = 225s = 3m45s"
}
EXIT=0
```

**执行命令 2（机器可判部分：独立浏览器/API/DB 脚本）**

```bash
cd H:/ExamGraph && node .tmp/workflow/qa-web05-r2/qa-web05-r2.cjs > .tmp/workflow/qa-web05-r2/qa-web05-r2.log 2>&1; echo "EXIT=$?"
```

**真实输出 2**（AC1 对应的原始 CHECK 行与退出，来自 `qa-web05-r2.log:1-2,5-6`）

```text
api and vite ready
CHECK web05_ac1_counts_submission_db_timer: PASS :: {"courseId":"c_b7582a04-bf0b-48f1-b75b-87345ad3c1c3","subject":"qa_r2a_mxsw3ep4","chaptersCounts":[{"chapterId":"ch1","count":"3","text":"第一章 基础3 题"},{"chapterId":"ch2","count":"3","text":"第二章 进阶3 题"},{"chapterId":"ch3","count":"3","text":"第三章 综合3 题"}],"initial":{"groups":[{"chapterId":"ch1","count":"3","text":"第一章 基础3 题"},{"chapterId":"ch2","count":"3","text":"第二章 进阶3 题"},{"chapterId":"ch3","count":"3","text":"第三章 综合3 题"}],"groupsCount":3,"visibleChapterScreen":1,"renderedQuestions":3,"progressNow":"0","progressMax":"9","remaining":"剩余 9 题","chapterTitle":"第一章 基础","timer0":"00:00","submitDisabled":true},"timerAfter1_3s":"00:01","submitEnabledAfterFill":true,"secondChapterQuestions":3,"thirdChapterQuestions":3,"afterCh1":{"progressNow":"3","remaining":"剩余 6 题","gradeResults":["回答正确EXPL_qa5a_1_SECRET","回答正确EXPL_qa5a_2_SECRET","回答正确EXPL_qa5a_3_SECRET"],"gradeRequestCount":3},"afterAll":{"progressNow":"9","remaining":"剩余 0 题","gradeRequestCount":9,"timerBeforeFinish":"00:01"},"completed":{"completeText":"微测完成 已按 ENGINE-08 初始化并写入 4 个节点的掌握度； 总用时 00:02。 进入今日计划","elapsed":"00:02","gradeRequests":[{"itemId":"qa5a_q1","answer":"C"},{"itemId":"qa5a_q2","answer":"true"},{"itemId":"qa5a_q3","answer":"10"},{"itemId":"qa5a_q4","answer":"B"},{"itemId":"qa5a_q5","answer":"-200"},{"itemId":"qa5a_q6","answer":"A"},{"itemId":"qa5a_q7","answer":"A"},{"itemId":"qa5a_q8","answer":"false"},{"itemId":"qa5a_q9","answer":"D"}],"gradeMethods":["POST"],"gradeUrls":["/api/v1/grade"]},"dbNodeRows":[{"node_id":"qa5a_n1","p":0.72,"source":"quiz"},{"node_id":"qa5a_n2","p":0.72,"source":"quiz"},{"node_id":"qa5a_n3","p":0.72,"source":"quiz"},{"node_id":"qa5a_n4","p":0.51,"source":"default"}],"dbNodeStates":{"qa5a_n1":{"p":0.72,"source":"quiz","updatedAt":"2026-12-18T11:13:11.601Z"},"qa5a_n2":{"p":0.72,"source":"quiz","updatedAt":"2026-12-18T11:13:11.601Z"},"qa5a_n3":{"p":0.72,"source":"quiz","updatedAt":"2026-12-18T11:13:11.601Z"},"qa5a_n4":{"p":0.51,"source":"default","updatedAt":"2026-12-18T11:13:11.601Z"}},"apiRequests":["GET /src/api/client.ts","GET /src/api/errors.ts","GET /src/api/sse.ts","GET /api/v1/courses/c_b7582a04-bf0b-48f1-b75b-87345ad3c1c3/graph","GET /api/v1/courses/c_b7582a04-bf0b-48f1-b75b-87345ad3c1c3/quiz","POST /api/v1/grade","POST /api/v1/courses/c_b7582a04-bf0b-48f1-b75b-87345ad3c1c3/state"],"pageErrors":[],"note":"automated flow elapsed/timer only proves timer runs; NOT human trial time"}
cleanup remaining users=0
EXIT=0
```

**执行命令 3（记录检索）**

```bash
cd H:/ExamGraph && grep -rniE "人工计时|真人试做|试做时间|human[ _-]?timing|trial[ _-]?time" --include="*.md" --include="*.json" --include="*.csv" --include="*.txt" --include="*.ts" --include="*.vue" --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=.worktrees --exclude-dir=.tmp --exclude-dir=qa_reports . ; echo "GREP_EXIT=$?"
cd H:/ExamGraph && find data docs apps/web -maxdepth 5 -type f | grep -iE "timing|trial|计时|试做" ; echo "FIND_GREP_EXIT=$?"
```

**真实输出 3**

```text
$ grep -rniE "人工计时|真人试做|试做时间|human[ _-]?timing|trial[ _-]?time" --include="*.md" --include="*.json" --include="*.csv" --include="*.txt" --include="*.ts" --include="*.vue" --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=.worktrees --exclude-dir=.tmp --exclude-dir=qa_reports . ; echo "GREP_EXIT=$?"
./feature_list.json:1178:        { "id": "AC1", "criterion": "每章 2–3 道微测题，目标作答时长 3–5 分钟", "check": "对三章共 9 题的课程统计各章数量，记录代表性真人试做时间；自动填写只检查流程", "evidence": "各章题数、完整提交和人工计时记录" },
GREP_EXIT=0
$ find data docs apps/web -maxdepth 5 -type f | grep -iE "timing|trial|计时|试做" ; echo "FIND_GREP_EXIT=$?"
data/reports/web05-human-trial-2026-12-18.md
FIND_GREP_EXIT=0
```

**执行命令 4（记录声称环境 `/c/demo/quiz` 可行性 + 真实 DB demo 课程检查）**

```bash
cd H:/ExamGraph && node .tmp/workflow/qa-web05-r2/check-demo-route.cjs; echo "EXIT=$?"
cd H:/ExamGraph && node -e "
const {Pool}=require('pg');const p=new Pool({connectionString:'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'});
(async()=>{const r=await p.query(\"select id,name from public.courses where id in ('demo','c_demo')\");console.log(JSON.stringify(r.rows));const all=await p.query('select id,name from public.courses order by created_at');console.log(JSON.stringify(all.rows));await p.end();})();
"
```

**真实输出 4**

```text
{
  "route": "http://127.0.0.1:4273/c/demo/quiz",
  "overview": [
    {
      "chapterId": "ch1",
      "count": "3",
      "text": "第一章 基础3 题"
    },
    {
      "chapterId": "ch2",
      "count": "3",
      "text": "第二章 进阶3 题"
    },
    {
      "chapterId": "ch3",
      "count": "3",
      "text": "第三章 综合3 题"
    }
  ],
  "timer0": "00:00",
  "timer1": "00:01",
  "chapters": [
    {
      "index": 0,
      "questions": [
        "q1",
        "q2",
        "q3"
      ]
    },
    {
      "index": 1,
      "questions": [
        "q4",
        "q5",
        "q6"
      ]
    },
    {
      "index": 2,
      "questions": [
        "q7",
        "q8",
        "q9"
      ]
    }
  ],
  "gradeCalls": 9,
  "statePosts": [
    {
      "method": "POST",
      "url": "http://127.0.0.1:4273/api/v1/courses/demo/state",
      "body": "{\"nodeStates\":{\"n1\":{\"p\":0.52,\"source\":\"quiz\",\"updatedAt\":\"2026-12-18T11:13:22.735Z\"},\"n2\":{\"p\":0.12,\"source\":\"quiz\",\"updatedAt\":\"2026-12-18T11:13:22.735Z\"},\"n3\":{\"p\":0.37,\"source\":\"quiz\",\"updatedAt\":\"2026-12-18T11:13:22.735Z\"},\"n_extra\":{\"p\":0.51,\"source\":\"default\",\"updatedAt\":\"2026-12-18T11:13:22.735Z\"}}}"
    }
  ],
  "completeText": "微测完成 已按 ENGINE-08 初始化并写入 4 个节点的掌握度； 总用时 00:02。 进入今日计划",
  "elapsed": "00:02",
  "mockStateDemoNodeStates": {
    "n1": {
      "p": 0.52,
      "source": "quiz",
      "updatedAt": "2026-12-18T11:13:22.735Z"
    },
    "n2": {
      "p": 0.12,
      "source": "quiz",
      "updatedAt": "2026-12-18T11:13:22.735Z"
    },
    "n3": {
      "p": 0.37,
      "source": "quiz",
      "updatedAt": "2026-12-18T11:13:22.735Z"
    },
    "n_extra": {
      "p": 0.51,
      "source": "default",
      "updatedAt": "2026-12-18T11:13:22.735Z"
    }
  },
  "pageErrors": []
}
EXIT=0
[]
[{"id":"qa-c3","name":"QA课程3"},{"id":"qa-c4","name":"QA课程4"}]
```

> 说明：上面 `check-demo-route.cjs` 的 `elapsed:"00:02"` 是自动化流程耗时，仅用于验证 `/c/demo/quiz` 环境可行性，**不冒充**真人试做时间；记录声称的 3m45s 只能由声明人提供。

**判定**：`FAIL`（机器部分 3/3/3、完整提交、ENGINE-08 写入全部通过；但 `data/reports/web05-human-trial-2026-12-18.md:9` 各章耗时之和 `43+61+61=165s=2m45s` 与 `:7/:10/:11` 的总耗时 `3m45s`/UI `3:45`（225s）相差 60s 且无说明，凭据内部不一致无法确定目标作答时长 3–5 分钟，按 §3.2/§3.5 判 FAIL；不以自动化耗时冒充真人试做时间。）

### AC2

**执行命令**

```bash
cd H:/ExamGraph && node .tmp/workflow/qa-web05-r2/qa-web05-r2.cjs > .tmp/workflow/qa-web05-r2/qa-web05-r2.log 2>&1; echo "EXIT=$?"
```

**真实输出**（AC2 对应的原始 CHECK 行，来自 `qa-web05-r2.log:3,5-6`）

```text
CHECK web05_ac2_manual_skip_red_yellow_green_db: PASS :: {"courseId":"c_f5ff5fe7-1afe-452f-adb7-b55061a04572","subject":"qa_r2b_mxsw3ep4","manualChapters":3,"defaultColors":[{"ch":"ch1","redChecked":true},{"ch":"ch2","redChecked":true},{"ch":"ch3","redChecked":true}],"gradeCalls":0,"savedText":"已写入手动初始化（source=manual）。","statePostBody":{"nodeStates":{"qa5b_n1":{"p":0.15,"source":"manual","updatedAt":"2026-12-18T11:13:12.468Z"},"qa5b_n2":{"p":0.55,"source":"manual","updatedAt":"2026-12-18T11:13:12.468Z"},"qa5b_n3":{"p":0.9,"source":"manual","updatedAt":"2026-12-18T11:13:12.468Z"},"qa5b_n4":{"p":0.9,"source":"manual","updatedAt":"2026-12-18T11:13:12.468Z"}}},"dbUserNodeState":[{"node_id":"qa5b_n1","p":0.15,"source":"manual"},{"node_id":"qa5b_n2","p":0.55,"source":"manual"},{"node_id":"qa5b_n3","p":0.9,"source":"manual"},{"node_id":"qa5b_n4","p":0.9,"source":"manual"}],"dbApiNodeStates":{"qa5b_n1":{"p":0.15,"source":"manual","updatedAt":"2026-12-18T11:13:12.468Z"},"qa5b_n2":{"p":0.55,"source":"manual","updatedAt":"2026-12-18T11:13:12.468Z"},"qa5b_n3":{"p":0.9,"source":"manual","updatedAt":"2026-12-18T11:13:12.468Z"},"qa5b_n4":{"p":0.9,"source":"manual","updatedAt":"2026-12-18T11:13:12.468Z"}},"note":"n3 has hard prerequisite n2->n3; manual source keeps p=0.90 > 0.55+0.25","pageErrors":[]}
cleanup remaining users=0
EXIT=0
```

**判定**：`PASS`（手动选红/黄/绿后真实 DB `public.user_node_state` 与 `api.user_study_state` 均为 0.15/0.55/0.90/0.90、`source='manual'`，0 次 `/grade`，硬先修 `n2→n3` 因 manual 不受上限 0.80 约束）

### AC3

**执行命令 1（独立浏览器/API/DB + 真实 SSE）**

```bash
cd H:/ExamGraph && node .tmp/workflow/qa-web05-r2/qa-web05-r2.cjs > .tmp/workflow/qa-web05-r2/qa-web05-r2.log 2>&1; echo "EXIT=$?"
```

**真实输出 1**（AC3 对应的原始 CHECK 行，来自 `qa-web05-r2.log:4-6`）

```text
CHECK web05_ac3_projection_sse_preset_tolerance_boundaries: PASS :: {"courseId":"c_3cc19561-a076-4d8e-8d8a-8a45cb2df8e2","subject":"qa_r2c_mxsw3ep4","quizStatus":200,"quizItemIds":["qa5c_q1","qa5c_q2","qa5c_q3","qa5c_q4","qa5c_q5","qa5c_q6","qa5c_q7","qa5c_q8","qa5c_q9"],"sensitiveKeys":[],"rawForbidden":[],"quizQ3":{"id":"qa5c_q3","courseId":"c_3cc19561-a076-4d8e-8d8a-8a45cb2df8e2","chapterId":"ch1","nodeId":"qa5c_n1","qtype":"numeric_fill","stem":"题干 qa5c 第 3 题","evidence":[{"docId":"d_1","page":1,"blocks":["b1"]}],"trustTier":"human_verified","usage":"diagnostic"},"quizQ5":{"id":"qa5c_q5","courseId":"c_3cc19561-a076-4d8e-8d8a-8a45cb2df8e2","chapterId":"ch2","nodeId":"qa5c_n2","qtype":"numeric_fill","stem":"题干 qa5c 第 5 题","evidence":[{"docId":"d_1","page":1,"blocks":["b1"]}],"trustTier":"human_verified","usage":"diagnostic"},"dbQ3Tolerance":0.5,"dbQ5HasTolerance":false,"sse":{"jobId":"j_77821cd3-e107-4e1c-b14d-bd6ae5f1332b","status":200,"forbidden":[],"text":"event: stage\nid: 1\ndata: {\"stage\":\"S9\",\"status\":\"running\",\"progress\":0.5}\n\nevent: checkpoint\nid: 2\ndata: {\"stage\":\"S9\",\"usage\":{\"prompt\":1000,\"completion\":500},\"payload\":{\"itemsCount\":9}}\n\nevent: done\nid: 3\ndata: {\"courseId\":\"c_3cc19561-a076-4d8e-8d8a-8a45cb2df8e2\",\"cost\":{\"chars\":200,\"tokens\":1500},\"stats\":{}}\n\n"},"preAnswer":{"jsonResponseCount":3,"jsonUrls":["http://127.0.0.1:4273/health","http://127.0.0.1:4273/api/v1/courses/c_3cc19561-a076-4d8e-8d8a-8a45cb2df8e2/graph","http://127.0.0.1:4273/api/v1/courses/c_3cc19561-a076-4d8e-8d8a-8a45cb2df8e2/quiz?usage=diagnostic"],"initialSensitive":[],"sentinelResponses":[],"bodyHasSentinel":false,"bodyHasCorrectWrong":false,"preAnswerGradeRequests":0,"quizPageOpenedSse":false},"afterGrade":{"results":["回答正确EXPL_qa5c_1_SECRET","回答正确EXPL_qa5c_2_SECRET","回答正确EXPL_qa5c_3_SECRET"],"gradeRequests":[{"itemId":"qa5c_q1","answer":"C"},{"itemId":"qa5c_q2","answer":"true"},{"itemId":"qa5c_q3","answer":"10.5"}]},"q3Boundary":{"10.5":{"status":200,"body":{"correct":true,"explanation":"EXPL_qa5c_3_SECRET"},"text":"{\"correct\":true,\"explanation\":\"EXPL_qa5c_3_SECRET\"}","keys":["correct","explanation"]},"10.6":{"status":200,"body":{"correct":false,"explanation":"EXPL_qa5c_3_SECRET"},"text":"{\"correct\":false,\"explanation\":\"EXPL_qa5c_3_SECRET\"}","keys":["correct","explanation"]},"9.5":{"status":200,"body":{"correct":true,"explanation":"EXPL_qa5c_3_SECRET"},"text":"{\"correct\":true,\"explanation\":\"EXPL_qa5c_3_SECRET\"}","keys":["correct","explanation"]},"9.49":{"status":200,"body":{"correct":false,"explanation":"EXPL_qa5c_3_SECRET"},"text":"{\"correct\":false,\"explanation\":\"EXPL_qa5c_3_SECRET\"}","keys":["correct","explanation"]}},"q5Boundary":{"-201.5":{"status":200,"body":{"correct":true,"explanation":"EXPL_qa5c_5_SECRET"},"text":"{\"correct\":true,\"explanation\":\"EXPL_qa5c_5_SECRET\"}","keys":["correct","explanation"]},"-202":{"status":200,"body":{"correct":true,"explanation":"EXPL_qa5c_5_SECRET"},"text":"{\"correct\":true,\"explanation\":\"EXPL_qa5c_5_SECRET\"}","keys":["correct","explanation"]},"-202.01":{"status":200,"body":{"correct":false,"explanation":"EXPL_qa5c_5_SECRET"},"text":"{\"correct\":false,\"explanation\":\"EXPL_qa5c_5_SECRET\"}","keys":["correct","explanation"]},"-198":{"status":200,"body":{"correct":true,"explanation":"EXPL_qa5c_5_SECRET"},"text":"{\"correct\":true,\"explanation\":\"EXPL_qa5c_5_SECRET\"}","keys":["correct","explanation"]}},"gradeKeysOk":true,"pageErrors":[]}
cleanup remaining users=0
EXIT=0
```

**执行命令 2（客户端预置/敏感字段检索）**

```bash
cd H:/ExamGraph && grep -rn "data/presets\|presets/" apps/web/src apps/web/e2e apps/web/index.html ; echo "GREP_EXIT=$?"
cd H:/ExamGraph && grep -rn "answerKey\|numericTolerance\|explanation" apps/web/src apps/web/e2e apps/web/index.html | head -40
```

**真实输出 2**

```text
$ grep -rn "data/presets\|presets/" apps/web/src apps/web/e2e apps/web/index.html ; echo "GREP_EXIT=$?"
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

**判定**：`PASS`（首次加载/取题/真实 SSE/客户端预置检索均无三种敏感字段或等价答案提示；q3 显式容差 0.5 与 q5 默认容差 2 的 `/grade` 边界正确；判分后 UI 才显示正确性与解析）

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify`（含 PG 集成门控） | PASS | 命令：`cd H:/ExamGraph && EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph' EXAMGRAPH_PG_TEST=1 pnpm verify`；退出码 0（`verify.exit` 为 `EXIT=0`）；lint/typecheck/test/check:boundaries/check:strict/check:strict --negative 全过，原文见下。完整日志 `.tmp/workflow/qa-web05-r2/verify.log`。 |
| `pnpm schema:check` | PASS | 命令：`cd H:/ExamGraph && pnpm schema:check`；退出码 0；32/32 schema 一致，原文见下。日志 `.tmp/workflow/qa-web05-r2/schema-check.log`。 |
| 本 feature 的公开契约 | PASS | 对照获批范围：`packages/schema`、`packages/engine`、`packages/docparse`、`apps/api`、`feature_list.json`、`examgraph.md`、`docs`、`data/fixtures` 均无改动（`git status --porcelain` 空）；`apps/web` 只调用既有契约 `GET /courses/:id/graph`、`GET /courses/:id/quiz?usage=diagnostic`、`POST /grade`、`POST /courses/:id/state`；`QuizQuestionProjection` 为客户端类型（`apps/web/src/api/client.ts:56-70`）；`apps/web/package.json` 仅新增仓内 workspace 链接 `@examgraph/engine: workspace:*`，lockfile 仅对应 3 行 workspace link，无新增外部依赖。 |
| 无密钥入库 | PASS | 见下方命令与输出：`.env.local` 被 `.gitignore:11` 忽略且未跟踪（`TRACKED=1` 表示 `git ls-files --error-unmatch` 未命中）；候选变更/未跟踪文件 secret 模式扫描 `MATCHES=0`。 |
| ADR-3 包边界 | PASS | `pnpm verify` 中 `check:boundaries`：`合计：88 个文件，0 处违规（允许范围：0）`（原文见下）。 |

**`pnpm verify` 完整原文（退出码 0，`.tmp/workflow/qa-web05-r2/verify.log`）**

```text
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
Scope: 9 of 10 workspace projects
packages/schema typecheck$ tsc --noEmit -p tsconfig.json
packages/db typecheck$ tsc --noEmit -p tsconfig.json
packages/media typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
packages/media typecheck: Done
packages/docparse typecheck: Done
packages/engine typecheck: Done
packages/schema typecheck: Done
packages/db typecheck: Done
packages/agent typecheck$ tsc --noEmit -p tsconfig.json
apps/web typecheck$ vue-tsc --noEmit -p tsconfig.json
packages/eval typecheck$ tsc --noEmit -p tsconfig.json
packages/eval typecheck: Done
packages/agent typecheck: Done
apps/web typecheck: Done
apps/api typecheck$ tsc --noEmit -p tsconfig.json
apps/api typecheck: Done
$ pnpm -r test && vitest run
Scope: 9 of 10 workspace projects
packages/schema test$ vitest run
packages/schema test:  RUN  v5.1.2 H:/ExamGraph/packages/schema
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  85 passed (85)
packages/schema test:    Start at  19:11:33
packages/schema test:    Duration  1.43s (import 92%, tests 3%, worker 3%, transform 2%)
packages/schema test: Done
packages/docparse test$ vitest run
packages/db test$ vitest run
packages/engine test$ vitest run
packages/media test$ vitest run
packages/media test:  RUN  v5.1.2 H:/ExamGraph/packages/media
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/packages/docparse
packages/db test:  RUN  v5.1.2 H:/ExamGraph/packages/db
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/packages/engine
packages/media test:  Test Files  4 passed (4)
packages/media test:       Tests  35 passed (35)
packages/media test:    Start at  19:11:35
packages/media test:    Duration  699ms (import 69%, tests 15%, worker 8%, transform 8%)
packages/media test: Done
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/docparse test:    Start at  19:11:35
packages/docparse test:    Duration  1.53s (import 75%, tests 19%, transform 4%, worker 2%)
packages/docparse test: Done
packages/db test:  Test Files  1 passed | 1 skipped (2)
packages/db test:       Tests  38 passed | 6 skipped (44)
packages/db test:    Start at  19:11:35
packages/db test:    Duration  1.71s (import 97%, worker 2%, transform 1%)
packages/db test: Done
packages/engine test:  Test Files  14 passed (14)
packages/engine test:       Tests  207 passed (207)
packages/engine test:    Start at  19:11:35
packages/engine test:    Duration  39.58s (tests 95%, import 4%, transform 1%)
packages/engine test: Done
apps/web test$ vitest run
packages/agent test$ vitest run
packages/eval test$ vitest run
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/packages/agent
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/packages/eval
apps/web test:  RUN  v5.1.2 H:/ExamGraph/apps/web
packages/agent test:  Test Files  13 passed (13)
packages/agent test:       Tests  101 passed (101)
packages/agent test:    Start at  19:12:15
packages/agent test:    Duration  3.68s (import 46%, tests 44%, transform 8%, worker 2%)
packages/agent test: Done
packages/eval test:  Test Files  6 passed (6)
packages/eval test:       Tests  32 passed (32)
packages/eval test:    Start at  19:12:15
packages/eval test:    Duration  3.89s (tests 76%, import 18%, transform 4%, worker 2%)
packages/eval test: Done
apps/web test:  Test Files  14 passed (14)
apps/web test:       Tests  84 passed (84)
apps/web test:    Start at  19:12:15
apps/web test:    Duration  13.39s (environment 98%, import 1%, tests 1%)
apps/web test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/apps/api
apps/api test: {"level":30,"time":1797592353533,"pid":81020,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1797592353536,"pid":81020,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":2.185099999999693,"msg":"request completed"}
apps/api test:  Test Files  18 passed (18)
apps/api test:       Tests  99 passed (99)
apps/api test:    Start at  19:12:29
apps/api test:    Duration  11.30s (tests 59%, import 39%, transform 1%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph


 Test Files  14 passed (14)
      Tests  115 passed (115)
   Start at  19:12:40
   Duration  6.62s (tests 90%, import 6%, transform 4%)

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
.tmp/strict-xWWGCa/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-xWWGCa/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-xWWGCa/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-xWWGCa/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
```

`EXIT=0`（`.tmp/workflow/qa-web05-r2/verify.exit` 原文为 `EXIT=0`）

**`pnpm schema:check` 原文（退出码 0）**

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
EXIT=0
```

**公开契约 / 无密钥 检查原文**

```text
$ git ls-files --error-unmatch .env.local >/dev/null 2>&1; echo TRACKED=$?
TRACKED=1
$ git check-ignore -v .env.local; echo EXIT=$?
.gitignore:11:.env.local	.env.local
EXIT=0
$ git status --porcelain=v1 -- packages/schema packages/engine packages/docparse apps/api feature_list.json examgraph.md docs data/fixtures; echo EXIT=$?
EXIT=0
$ FILES=$(git diff HEAD --name-only --diff-filter=ACM -- apps packages scripts config; git ls-files --others --exclude-standard -- apps packages scripts config)
apps/web/e2e/mock-api-server.mjs
apps/web/package.json
apps/web/src/api/client.test.ts
apps/web/src/api/client.ts
apps/web/src/router/index.ts
apps/web/src/testing/fake-api.ts
apps/web/vite.config.ts
apps/web/e2e/web03-web05.spec.ts
apps/web/src/lib/import-progress.test.ts
apps/web/src/lib/import-progress.ts
apps/web/src/lib/quiz.test.ts
apps/web/src/lib/quiz.ts
apps/web/src/views/ImportProgress.test.ts
apps/web/src/views/ImportProgress.vue
apps/web/src/views/Quiz.test.ts
apps/web/src/views/Quiz.vue
$ echo "$FILES" | while read f; do [ -f "$f" ] && grep -HnE "<secret-pattern>" "$f"; done; echo "MATCHES=$N"
MATCHES=0
```

**候选 Playwright e2e 补充核对（退出码 0；不替代独立脚本）**

```bash
cd H:/ExamGraph/apps/web && pnpm exec playwright test
```

```text
[WebServer] $ vite "--host" "127.0.0.1" "--port" "4273" "--strictPort"

Running 9 tests using 1 worker

  ✓  1 e2e\web01.spec.ts:23:1 › AC1：11 条路由均可达，参数化路由定位到指定资源 (1.2s)
  ✓  2 e2e\web01.spec.ts:46:1 › AC2：断网 5 秒恢复后 SSE 自动重连并补发事件 (6.2s)
  ✓  3 e2e\web01.spec.ts:61:1 › AC3：接口 500 统一 toast，无未捕获异常 (353ms)
  ✓  4 e2e\web02-web04.spec.ts:9:1 › WEB-02 AC1/AC2：拒绝隐私告知无请求；确认后授权落 settings，2 pptx + 1 pdf 合并为一门课 (946ms)
  ✓  5 e2e\web02-web04.spec.ts:101:1 › WEB-02 AC3：上传 .ppt 旧格式给出「请另存为 .pptx」可读错误且不发起上传 (381ms)
  ✓  6 e2e\web02-web04.spec.ts:116:1 › WEB-04 AC1–AC3：目标分联动 p′/margin、预算下限校验、保存后刷新仍在 (869ms)
  ✓  7 e2e\web03-web05.spec.ts:9:1 › WEB-03 AC1–AC3：阶段/节点去重/最终图谱对齐/用量/资产/游标，刷新后全量重放恢复 (649ms)
  ✓  8 e2e\web03-web05.spec.ts:51:1 › WEB-05 AC1/AC3：按章分组 3×3 题、一次一屏、进度/剩余题数、服务端判分后初始化掌握度 (1.1s)
  ✓  9 e2e\web03-web05.spec.ts:125:1 › WEB-05 AC2：跳过微测手动选红/黄/绿写入 source=manual 的 0.15/0.55/0.90 (549ms)

  9 passed (14.7s)
EXIT=0
```

## 八、规格疑问

- **AC1 人工计时记录内部不一致（阻断项）**：`data/reports/web05-human-trial-2026-12-18.md:9` 各章耗时之和 `43s+1m1s+1m1s=2m45s`，而 `:7/:10/:11` 总耗时/UI 读数为 `3 分 45 秒`/`3m45s`/`3:45`，相差 60 秒且无说明。若按各章值为准则总时长低于 3–5 分钟；若按总耗时/UI 读数为准则满足 3–5 分钟。按 `qa_template.md` §3.2「验收方自己不确定 → FAIL」，本轮 AC1 判 FAIL；需声明人本人补正记录（见 §五）后开 round 3。
- **试做环境为 e2e mock 而非真实 API/DB（非阻塞备注）**：记录写 `http://127.0.0.1:4273/c/demo/quiz`，真实 Postgres 无 `demo`/`c_demo` 课程（仅 `qa-c3`/`qa-c4`），该路由仅在 `apps/web/e2e/mock-api-server.mjs`（4274，内存态）下可完整走通；实测可复现 3/3/3 九题与 9 次 `/grade`，但「成功提交」写入 mock 内存而非真实 DB。建议声明人在记录中注明后端环境，便于后续复现与判断「真人试做」的代表性。
- **代表性样本量（非阻塞观察）**：当前仅 1 名声明人（项目负责人本人 `GLQ(人工)`），属于内部代表性样本而非目标学生样本；如负责人要求更强的代表性，可后续补多名真人试做取中位数。本轮不作为独立失败原因。
- **题量约束归属（沿用 round 1 观察）**：`feature_list.json:1178` 要求每章 2–3 题，但 `WEB-05` 只展示 `/quiz?usage=diagnostic` 返回的题并分组；现有预置课 `data/presets/tcpip-routing-2026/quiz.json` 按章 7/3、`data/presets/public-health-surveillance/quiz.json` 仅 1 章 4 题，均不满足每章 2–3 题；S9 生产方 AGENT-08 尚未实现。本轮按 AC1 `check` 指定的三章 9 题夹具验收，建议后续在 S9/预置数据侧明确保证每章 2–3 题，或由负责人明确约束归属。
- **SSE 生产方尚未实现（非阻塞备注）**：本轮在真实 API 上以 `public.job_events` 写入 §7.2 标准 `stage`/`checkpoint`/`done` 事件验证 SSE 原文无敏感字段且 Quiz 页不建立 SSE 连接；API-02/AGENT-08 真实管线事件尚未实现，未来 S9 若把完整 `QuizItem` 放进 `checkpoint.payload`，需由生产方投影去除 `answerKey`/`explanation`/`numericTolerance`，并在该批次复验 WEB-05 AC3。
- **前端模块图备注（沿用 round 1，非阻塞）**：`Quiz.vue` 从 `@examgraph/engine` 桶入口导入 `initializeFromQuiz`，Vite 开发模式浏览器模块图会加载 `packages/engine/src/grade.ts` 等源码（含公开判分与默认容差公式），不含任何题目答案/解析/具体容差数值，不构成 AC3 泄露；若需收敛客户端暴露面可后续改子路径导出（涉及包导出需负责人裁决）。

## 九、结论摘要（不超过 5 行）

WEB-05 round 2 总判定 FAIL：AC2（手动跳过写 DB 0.15/0.55/0.90 source=manual）与 AC3（答前不泄露、显式/默认容差判分与判分后解析）均 PASS；AC1 机器部分（三章 3/3/3、一次一屏、9 次 /grade 与 ENGINE-08 写库）PASS。AC1 新增的人工计时记录字段齐备且声明人标注为人工（非开发 Agent），但 `data/reports/web05-human-trial-2026-12-18.md:9` 各章耗时 43s+1m1s+1m1s=2m45s 与 `:10/:11` 总耗时 3m45s / UI 3:45 相差 60s，记录内部自相矛盾，无法确定目标作答时长 3–5 分钟，按 §3.2/§3.5 判 FAIL。批次附加检查（verify 退出 0、32 schema 一致、边界 88 文件 0 违规、公开契约与无密钥检查）全部 PASS；未发现影响 WEB-03 的失败或阻塞。下一步请声明人本人核对并补正人工计时记录（不改代码；若实际为 2m45s 则需重做试做），再开 round 3 由全新验收方复核 AC1。
