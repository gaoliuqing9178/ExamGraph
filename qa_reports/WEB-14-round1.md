# 验收报告 · WEB-14

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | WEB-14 |
| feature_title | 三档清单与一键纳入：主线（含保底）/最后冲刺/建议暂缓，纳入前 dry-run 预览被挤出的任务与分差。 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-21 / T11** |
| 报告生成时间 | 2026-12-21 21:21 |
| 代码基线 | dev HEAD `824d2051866266076f1174f8436ae64572eaa855` + 当前工作区候选变更（`git diff --name-status` 与 `git ls-files --others --exclude-standard` 原文见 `.tmp/workflow/qa-media02-web10-web14/contract-audit.log`；已核对 `packages/schema`、`apps/api`、`packages/engine` 零差异）。验收方只写 `.tmp/workflow/qa-media02-web10-web14/` 下的临时脚本/日志与本批 3 份报告，未修改候选源码、测试断言或规格。 |
| 验收方 | QA-MEDIA02-WEB10-WEB14-R1（独立验收子代理，全新上下文，未参与实现） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 新种子与预置 `forcedInclude:['n1']` 两种场景下，dry-run 预览 `{+5 分钟, 路由表（-5 分）, 预计分差 10 分, 预计分变化 0 分}` 与确认后实际结果四项完全一致；持久化 `forcedInclude` 分别为 `['n3']`、`['n1','n3']`（§六 AC1）。 |
| AC2 | PASS | 预置 `forcedInclude:['n1']` 与计划：打开预览后取消，期间仅 1 次 `POST /plan/dry-run`、0 次 `/plan` 或 `/state` 写入；前后持久化 state 深比较完全一致（`forcedInclude` 均 `['n1']`），主档条目前后均 `['n1','n2']`，无结果面板残留（§六 AC2）。 |
| AC3 | PASS | 暂缓档 3 条 `n2/n3/n_extra` 分别携带 `low_ratio/long_chain/low_signal` 与标签"提分性价比低/先修链较长/依据信号不足"，且依据、置信度、风险均非空；缺失数 `missing=0`（§六 AC3）。 |

> 总判定规则：全部 AC 为 PASS 且附加检查全过 → `PASS`；本轮 AC1–AC3 与批次附加检查全部通过，总判定 `PASS`。

## 三、通过 / 失败原因

全部 AC 达成。浏览器级独立脚本在候选 Vite（4273）+ 仓库既有 e2e mock API（4274）上分别验证：
- AC1：预览弹窗与确认结果两处显示数值均为"耗时增量 +5 分钟、被挤出任务 路由表（-5 分）、预计分差 10 分、预计分变化 0 分"；预置 `forcedInclude:['n1']` 时确认后持久化为 `['n1','n3']`，请求体 `edit.forcedInclude=['n3']` 与确认后 `POST /plan` 请求 `state.edits.forcedInclude` 一致。
- AC2：以"点击一键纳入"至"取消"为观察窗口，网络写操作只有 `POST /api/v1/courses/c_1/plan/dry-run`（只读预览），无 `POST /plan` 或 `POST /state`；取消前后 `GET /state` 返回完全一致（`forcedInclude` 保持 `['n1']`），主档列表保持 `['n1','n2']`，未出现纳入结果面板。说明：页面初次加载时按设计调用一次 `POST /plan` 计算当前计划（发生在预览/取消窗口之前，mock 中不落计划记录）；真实 API 的 dry-run 零持久化副作用由已归档 API-03 与本次共同基线 `pnpm verify` 的 PG 集成测试（apps/api 18 文件 99 测试全过）覆盖。
- AC3：以每日 15 分钟构造 3 条暂缓项，三档 Tab 标签顺序为"主线（含保底）/最后冲刺/建议暂缓"；暂缓项原因、依据、置信度、风险全部展示，逐条枚举校验 `missing=0`。

## 四、复现步骤

> 环境：Windows 11 + Git Bash；Node v22.20.0；pnpm 11.1.3。工作目录 `H:/ExamGraph`。浏览器脚本使用 `apps/web/node_modules/@playwright/test`，从 `apps/web` 目录执行，脚本保存在 `.tmp/workflow/qa-media02-web10-web14/web14-ac{1,2,3}.mjs`。

```bash
# 0) 启动候选 Vite（4273）与仓库既有 mock API（4274），另开两个终端或后台运行
cd H:/ExamGraph/apps/web && pnpm dev --host 127.0.0.1 --port 4273 --strictPort &
cd H:/ExamGraph/apps/web && node e2e/mock-api-server.mjs &
# 等待就绪
curl -s http://127.0.0.1:4274/health

# 1) AC1：新旧 forcedInclude 两种场景下 dry-run 预览 vs 确认后实际
cd H:/ExamGraph/apps/web && node --input-type=module - < ../../.tmp/workflow/qa-media02-web10-web14/web14-ac1.mjs

# 2) AC2：预置 forcedInclude + 计划，打开预览后取消，比较前后持久化 state 与写请求
cd H:/ExamGraph/apps/web && node --input-type=module - < ../../.tmp/workflow/qa-media02-web10-web14/web14-ac2.mjs

# 3) AC3：暂缓项原因三选一与依据/置信度/风险展示
cd H:/ExamGraph/apps/web && node --input-type=module - < ../../.tmp/workflow/qa-media02-web10-web14/web14-ac3.mjs
```

**复现稳定性**：每次必现。三个独立脚本退出码均为 0；mock 状态每次由脚本先 `POST /__reset` 重置并预置，结果确定。

**最小复现数据**：脚本内联构造的 mock state（AC1：`dailyBudget=[{date:'2026-12-21',minutes:45}]`、可选 `edits.forcedInclude=['n1']`；AC2 同上；AC3：`dailyBudget=[{date:'2026-12-21',minutes:15}]`）；mock API 路由 `POST /__reset`、`POST/GET /api/v1/courses/c_1/state`、`GET /graph`、`POST /plan/dry-run`、`POST /plan`（`apps/web/e2e/mock-api-server.mjs`）。

## 五、解决方案

**无需修复（本轮验收通过）**
- 改动文件：无。
- 后续动作：由父 Agent 按流程归档本报告、更新 `qa_reports/INDEX.md` 与 `feature_list.json` 状态，并按 feature 提交。
- 回归风险：若后续改动 `apps/web/src/views/TierList.vue`、`apps/web/src/lib/tiers.ts`、`apps/web/src/api/client.ts` 的 dry-run/state 契约，需复跑 AC1–AC3；若真实 API 的 `POST /plan/dry-run` 或 `/state` 合并语义变更，需同步复跑 AC1/AC2 并核对 API-03。
- **验收复跑清单**：本报告 §六 AC1–AC3；关联补充：`pnpm --filter @examgraph/web test:e2e`（WEB-14 3 条 + 全量 21 条通过）。

## 六、证据附录

### AC1

**执行命令**

```bash
cd H:/ExamGraph/apps/web && node --input-type=module - < ../../.tmp/workflow/qa-media02-web10-web14/web14-ac1.mjs
```

**真实输出**

```text
{
  "ok": true,
  "scenarios": [
    {
      "label": "fresh",
      "seedForcedInclude": [],
      "dryRunRequestEdit": [
        {
          "forcedInclude": [
            "n3"
          ]
        }
      ],
      "preview": {
        "minutes": "+5 分钟",
        "displaced": "路由表（-5 分）",
        "gap": "10 分",
        "scoreDelta": "0 分"
      },
      "actual": {
        "minutes": "+5 分钟",
        "displaced": "路由表（-5 分）",
        "gap": "10 分",
        "scoreDelta": "0 分"
      },
      "equal": true,
      "previewText": "纳入预览 纳入《拥塞控制》需额外 +5 分钟 （新增任务合计 25 分钟，总耗时 35 → 40 分钟）。 将挤出任务： 路由表（-5 分） 预计分差 10 分 （纳入前 10 分），预计分变化 0 分。 确认纳入 取消",
      "resultText": "已纳入《拥塞控制》 耗时增量 +5 分钟 · 预计分差 10 分 · 预计分变化 0 分 被挤出任务： 路由表（-5 分）",
      "persistedForcedInclude": [
        "n3"
      ],
      "planPostsOnLoad": 1,
      "planPostsTotal": 2,
      "confirmPlanRequestForcedInclude": [
        "n3"
      ]
    },
    {
      "label": "existing-forcedInclude",
      "seedForcedInclude": [
        "n1"
      ],
      "dryRunRequestEdit": [
        {
          "forcedInclude": [
            "n3"
          ]
        }
      ],
      "preview": {
        "minutes": "+5 分钟",
        "displaced": "路由表（-5 分）",
        "gap": "10 分",
        "scoreDelta": "0 分"
      },
      "actual": {
        "minutes": "+5 分钟",
        "displaced": "路由表（-5 分）",
        "gap": "10 分",
        "scoreDelta": "0 分"
      },
      "equal": true,
      "previewText": "纳入预览 纳入《拥塞控制》需额外 +5 分钟 （新增任务合计 25 分钟，总耗时 35 → 40 分钟）。 将挤出任务： 路由表（-5 分） 预计分差 10 分 （纳入前 10 分），预计分变化 0 分。 确认纳入 取消",
      "resultText": "已纳入《拥塞控制》 耗时增量 +5 分钟 · 预计分差 10 分 · 预计分变化 0 分 被挤出任务： 路由表（-5 分）",
      "persistedForcedInclude": [
        "n1",
        "n3"
      ],
      "planPostsOnLoad": 1,
      "planPostsTotal": 2,
      "confirmPlanRequestForcedInclude": [
        "n1",
        "n3"
      ]
    }
  ]
}
```

**判定**：PASS。两种场景 `equal=true`，预览/实际均为 `minutes:+5 分钟 / displaced:路由表（-5 分） / gap:10 分 / scoreDelta:0 分`；持久化 `forcedInclude` 为 `['n3']` 与 `['n1','n3']`。

### AC2

**执行命令**

```bash
cd H:/ExamGraph/apps/web && node --input-type=module - < ../../.tmp/workflow/qa-media02-web10-web14/web14-ac2.mjs
```

**真实输出**

```text
{
  "ok": true,
  "beforeState": {
    "schemaVersion": 2,
    "courseId": "c_1",
    "target": 80,
    "dailyBudget": [
      {
        "date": "2026-12-21",
        "minutes": 45
      }
    ],
    "nodeStates": {},
    "done": [],
    "edits": {
      "edges": {},
      "addedEdges": [],
      "nodes": {},
      "forcedInclude": [
        "n1"
      ],
      "diagramOverride": {}
    },
    "params": {},
    "progress": {}
  },
  "afterState": {
    "schemaVersion": 2,
    "courseId": "c_1",
    "target": 80,
    "dailyBudget": [
      {
        "date": "2026-12-21",
        "minutes": 45
      }
    ],
    "nodeStates": {},
    "done": [],
    "edits": {
      "edges": {},
      "addedEdges": [],
      "nodes": {},
      "forcedInclude": [
        "n1"
      ],
      "diagramOverride": {}
    },
    "params": {},
    "progress": {}
  },
  "stateEqual": true,
  "forcedIncludeBefore": [
    "n1"
  ],
  "forcedIncludeAfter": [
    "n1"
  ],
  "modalVisible": true,
  "armedRequests": [
    {
      "kind": "dry-run",
      "url": "http://127.0.0.1:4273/api/v1/courses/c_1/plan/dry-run",
      "armed": true
    }
  ],
  "writesDuringPreviewOrCancel": [],
  "dryRunDuringPreviewCount": 1,
  "planRequestsOnInitialLoad": 1,
  "mainBefore": [
    "n1",
    "n2"
  ],
  "mainAfter": [
    "n1",
    "n2"
  ],
  "mainEqual": true,
  "resultPanelCount": 0
}
```

**判定**：PASS。`stateEqual=true`、`forcedIncludeBefore/After=['n1']`、`modalVisible=true`、`armedRequests` 仅 1 条 `dry-run`、`writesDuringPreviewOrCancel=[]`、`mainEqual=true`、`resultPanelCount=0`。

### AC3

**执行命令**

```bash
cd H:/ExamGraph/apps/web && node --input-type=module - < ../../.tmp/workflow/qa-media02-web10-web14/web14-ac3.mjs
```

**真实输出**

```text
{
  "ok": true,
  "tabLabels": [
    "主线（含保底） 0",
    "最后冲刺 1",
    "建议暂缓 3"
  ],
  "deferItemCount": 3,
  "deferItems": [
    {
      "nodeId": "n2",
      "dataReason": "low_ratio",
      "reasonText": "暂缓原因：提分性价比低",
      "basis": "范围 40% · 真题 30% · 作业 20% · 大纲 10%",
      "confidence": "70%",
      "risk": "仅基于现有样本估算，如老师口头强调请一键纳入"
    },
    {
      "nodeId": "n3",
      "dataReason": "long_chain",
      "reasonText": "暂缓原因：先修链较长",
      "basis": "范围 40% · 真题 30% · 作业 20% · 大纲 10%",
      "confidence": "70%",
      "risk": "仅基于现有样本估算，如老师口头强调请一键纳入"
    },
    {
      "nodeId": "n_extra",
      "dataReason": "low_signal",
      "reasonText": "暂缓原因：依据信号不足",
      "basis": "范围 40% · 真题 30% · 作业 20% · 大纲 10%",
      "confidence": "40%",
      "risk": "仅基于现有样本估算，如老师口头强调请一键纳入"
    }
  ],
  "allowed": [
    "low_ratio",
    "long_chain",
    "low_signal"
  ],
  "labels": [
    "提分性价比低",
    "先修链较长",
    "依据信号不足"
  ],
  "missing": 0
}
```

**判定**：PASS。`tabLabels` 含三个正确 Tab，`deferItemCount=3`，`data-reason` 覆盖 `low_ratio/long_chain/low_signal`，`missing=0`。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify`（含 PG 集成门控） | PASS（退出码 0） | 同基线完整原文归档于 `qa_reports/MEDIA-02-round1.md` §七.1；日志 `.tmp/workflow/qa-media02-web10-web14/verify.log` |
| `pnpm schema:check` | PASS（32/32 一致） | `qa_reports/MEDIA-02-round1.md` §七.2；日志 `.tmp/workflow/qa-media02-web10-web14/schema-check.log` |
| 本 feature 公开契约 | PASS | `apps/web/src/api/client.ts` 新增 `dryRunPlan` 调用 `POST /api/v1/courses/:id/plan/dry-run`，与 §7.1/API-03 契约一致；`packages/schema`、`apps/api` 零 diff（`qa_reports/MEDIA-02-round1.md` §七.3）；路由 `/c/:id/list` 改为 `TierList.vue`，未改路径/名称 |
| 无密钥入库 | PASS | 同基线扫描 `NO_SECRET_MATCHES`（`qa_reports/MEDIA-02-round1.md` §七.3） |
| ADR-3 包边界 | PASS | `pnpm verify` 中 `check:boundaries` 88 文件 0 违规；web 前端变更不触碰 node 内置边界 |
| 依赖/许可 | PASS | 新增依赖均为 WEB-10 的 `@vue-flow/core@1.48.2`（MIT）与 `elkjs@0.12.2`（EPL-2.0 OR GPL-3.0-or-later），已记录批准与许可（`qa_reports/MEDIA-02-round1.md` §七.4） |
| Playwright e2e（补充） | PASS（全量 21 passed，含 WEB-14 3 条） | `qa_reports/MEDIA-02-round1.md` §七.5；日志 `.tmp/workflow/qa-media02-web10-web14/web-e2e.log` |

## 八、规格疑问（可选）

- 无阻塞疑问。说明：`dry-run 预览中的耗时与分差与实际纳入后一致` 在浏览器验收中使用仓库既有 mock API（与 `apps/web/e2e/web14.spec.ts` 同源）；真实 API 的 dry-run 无副作用与契约由 API-03 已归档报告及本次基线 PG 集成测试覆盖。若负责人要求以真实 API + Postgres 重跑本 AC，需额外构造鉴权/种子课程（当前候选未提供测试用户预置入口），不影响本轮基于候选前端实现的判定。

## 九、结论摘要

WEB-14 round 1 总判定 **PASS**：AC1（预览与确认实际四项数值一致，含预置 forcedInclude 场景）、AC2（取消期间 0 写请求且状态/主档不变）、AC3（3 条暂缓项原因齐全缺失 0）及批次附加检查全部通过。无阻塞、无影响其他 feature 的失败。下一步由父 Agent 归档并按 feature 提交。
