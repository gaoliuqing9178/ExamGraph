# 验收报告 · WEB-10

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | WEB-10 |
| feature_title | 依赖画布：Vue Flow + elkjs，章级聚合、点击节点高亮上下游、权重/掌握度视觉通道。 |
| 轮次 | round 2 |
| **本期项目进展日期** | **2026-12-21 / T9** |
| 报告生成时间 | 2026-12-21 21:31 |
| 代码基线 | dev HEAD `824d2051866266076f1174f8436ae64572eaa855` + 当前工作区未提交的候选变更（`git status -sb` 与 `git diff` 当前内容，原文见 §七.1；已核对 `packages/schema`、`apps/api`、`packages/engine` 零差异）。验收方只写 `.tmp/workflow/qa-media02-web10-r2/` 下的探针/日志与本批 2 份报告，未修改候选源码、测试断言或规格，未改动 round 1 报告与 `WEB-14-round1.md`。 |
| 验收方 | QA-MEDIA02-WEB10-R2（独立验收子代理，全新上下文，未参与实现） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 80 节点画布 3 次新上下文浏览器加载：墙钟 491/436/444 ms，`data-render-ms` 26/25/25 ms，FCP 348/296/296 ms，最长长任务 96/95/93 ms，均 < 1.5 s；80 个节点 DOM 齐全且首次节点出现时 80/80 在画布内，ELK 布局稳定后仍 80/80 可见，console error 0（§六 AC1）。 |
| AC2 | PASS | 金标 50 节点/59 边图在异步 ELK 布局并 fitView 后 50/50 节点在画布内；真实点击 `n-router`/`n-distance-vector`/`n-arp` 均成功，`data-highlighted=true` 集合与独立 BFS 计算的上游先修链∪下游直接解锁∪自身 3/3 完全相等，选中态与退暗数量正确，console error 0（§六 AC2）。 |
| AC3 | PASS | 6 节点夹具点击 `c` 高亮 `[a,b,c,e]`；切章级后 `data-selected-node=c` 且 `chapter:ch2` `selected=true`/`contains-selected=true`；切回节级、再切章级下钻 `ch2`（4 节点，高亮 `[c,e]`）、清除聚焦及再次章/节往返后，`c` 始终保持 `data-selected=true`、`data-highlighted=true`，完整视图高亮集合恢复 `[a,b,c,e]`（§六 AC3）。 |

> 总判定规则（不可协商）：全部 AC 为 PASS 且附加检查全过 → `PASS`；任一 AC 为 FAIL → `FAIL`。本轮三条 AC 与批次附加检查均通过 → 总判定 `PASS`。

## 三、通过 / 失败原因

全部 AC 达成。round 1 的 AC2 失败原因（异步 ELK 布局后未重算视口导致金标节点越出画布、不可点击）已修复：`apps/web/src/views/Graph.vue:49,144-163` 在 `applyElk` 合并坐标后调用 `fitView({ padding: 0.1, duration: 0 })` 并加 `applyingFit`/`userAdjustedViewport` 保护，`:min-zoom` 调整为 `0.02`；本轮实测金标 50 节点 50/50 可见且 3 个节点真实点击全部生效（§六 AC2）。AC1 首屏耗时 436–491 ms、AC3 选中态保持均通过。无阻塞项。

## 四、复现步骤

> 环境：Windows 11 + Git Bash；Node v22.20.0；pnpm 11.1.3；Playwright Chromium 已安装于本机缓存。工作目录均为 `H:/ExamGraph`。探针脚本与日志保留在 `.tmp/workflow/qa-media02-web10-r2/`。

```bash
cd H:/ExamGraph
pnpm install

# 0) 启动候选 Vite（4273）与仓库既有 mock API（4274），另开两个终端或后台运行
cd H:/ExamGraph/apps/web && pnpm dev --host 127.0.0.1 --port 4273 --strictPort &
cd H:/ExamGraph/apps/web && node e2e/mock-api-server.mjs &
curl -s http://127.0.0.1:4274/health

# 1) AC1：3 次新上下文加载 80 节点画布，采集 Performance/PerformanceObserver/CDP 指标与可见节点
cd H:/ExamGraph/apps/web && node --input-type=module - < ../../.tmp/workflow/qa-media02-web10-r2/web10-ac1.mjs

# 2) AC2：金标 50 节点图 ELK 布局后可见性 + 真实点击 3 节点与独立 BFS 集合比对
cd H:/ExamGraph/apps/web && node --input-type=module - < ../../.tmp/workflow/qa-media02-web10-r2/web10-ac2.mjs

# 3) AC3：6 节点夹具选中 c 后章级/节级切换、下钻 ch2、清除聚焦与再次往返的选中态与高亮比对
cd H:/ExamGraph/apps/web && node --input-type=module - < ../../.tmp/workflow/qa-media02-web10-r2/web10-ac3.mjs

# 4) 全量门禁（共享基线，原文归档于 qa_reports/MEDIA-02-round2.md §七.1）与候选 e2e
cd H:/ExamGraph
EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph' EXAMGRAPH_PG_TEST=1 pnpm verify > .tmp/workflow/qa-media02-web10-r2/verify.log 2>&1; echo "VERIFY_EXIT=$?"
pnpm --filter @examgraph/web test:e2e > .tmp/workflow/qa-media02-web10-r2/web-e2e.log 2>&1; echo "E2E_EXIT=$?"
```

**复现稳定性**：每次必现。AC1/AC2/AC3 探针退出码均为 0；候选 e2e 22 passed；ELK 布局后 fitView 稳定为 `translate(202.857px, 20.4206px) scale(0.298287)`（50/50 可见），重复运行一致。

**最小复现数据**：
- 金标图 `data/presets/tcpip-routing-2026/graph.json`（50 节点、59 边；SHA-256 `7021e4e4b11a756c7ff3297b99b1d8d35f4437d59e34e50e4abbbe299458ca57`）。
- 80 节点夹具为 mock API 的 `c_big`（80 节点/80 边）；6 节点夹具为 mock API 的 `c_graph`（6 节点/6 边）。
- 复现脚本：`.tmp/workflow/qa-media02-web10-r2/web10-ac{1,2,3}.mjs`。

## 五、解决方案

无需修复；本轮三条 AC 与批次附加检查全部通过，无遗留阻塞。建议保留候选新增的金标回归 e2e `apps/web/e2e/web10.spec.ts:80`（50 节点 ELK 后可完整 fit 并点击 `n-router`/`n-distance-vector`/`n-arp` 断言集合相等）作为后续改动守卫，后续涉及 `Graph.vue` 布局/视口的改动需复跑 WEB-10 AC1–AC3 与 `pnpm --filter @examgraph/web test:e2e`。**验收复跑清单**：本轮无（PASS）；若后续修改 `Graph.vue`/`Aggregate.ts`/`mock-api-server.mjs`，复跑 AC1、AC2、AC3 与全量 `pnpm verify`。

## 六、证据附录

### AC1

**执行命令**

```bash
cd H:/ExamGraph/apps/web && node --input-type=module - < ../../.tmp/workflow/qa-media02-web10-r2/web10-ac1.mjs
```

**真实输出**

```text
{
  "runs": [
    {
      "run": 1,
      "wallMs": 491,
      "renderMsAttr": 26,
      "layout": "fallback",
      "domContentLoadedMs": 325.3,
      "loadEventEndMs": 342.8,
      "paints": [
        {
          "name": "first-paint",
          "startTime": 348
        },
        {
          "name": "first-contentful-paint",
          "startTime": 348
        }
      ],
      "nodeCount": 80,
      "uniqueNodeIds": 80,
      "visibleAtNodes": 80,
      "longTaskCount": 2,
      "maxLongTaskMs": 96,
      "cdp": {
        "TaskDurationMs": 316.2,
        "ScriptDurationMs": 98.6,
        "LayoutDurationMs": 19.7,
        "Nodes": 3009
      },
      "settled": {
        "layout": "elk",
        "visibleAfterSettle": 80,
        "transform": "translate(54.3228px, 267.084px) scale(0.0564348)"
      },
      "consoleErrors": []
    },
    {
      "run": 2,
      "wallMs": 436,
      "renderMsAttr": 25,
      "layout": "fallback",
      "domContentLoadedMs": 274.9,
      "loadEventEndMs": 291.1,
      "paints": [
        {
          "name": "first-paint",
          "startTime": 296
        },
        {
          "name": "first-contentful-paint",
          "startTime": 296
        }
      ],
      "nodeCount": 80,
      "uniqueNodeIds": 80,
      "visibleAtNodes": 80,
      "longTaskCount": 2,
      "maxLongTaskMs": 95,
      "cdp": {
        "TaskDurationMs": 307.5,
        "ScriptDurationMs": 95.6,
        "LayoutDurationMs": 18.8,
        "Nodes": 3009
      },
      "settled": {
        "layout": "elk",
        "visibleAfterSettle": 80,
        "transform": "translate(54.3228px, 267.084px) scale(0.0564348)"
      },
      "consoleErrors": []
    },
    {
      "run": 3,
      "wallMs": 444,
      "renderMsAttr": 25,
      "layout": "fallback",
      "domContentLoadedMs": 272.8,
      "loadEventEndMs": 289.2,
      "paints": [
        {
          "name": "first-paint",
          "startTime": 296
        },
        {
          "name": "first-contentful-paint",
          "startTime": 296
        }
      ],
      "nodeCount": 80,
      "uniqueNodeIds": 80,
      "visibleAtNodes": 80,
      "longTaskCount": 3,
      "maxLongTaskMs": 93,
      "cdp": {
        "TaskDurationMs": 314.9,
        "ScriptDurationMs": 93.9,
        "LayoutDurationMs": 18.7,
        "Nodes": 3009
      },
      "settled": {
        "layout": "elk",
        "visibleAfterSettle": 80,
        "transform": "translate(54.3228px, 267.084px) scale(0.0564348)"
      },
      "consoleErrors": []
    }
  ],
  "allLt1500ms": true
}
```

**判定**：PASS。3 次加载 `wallMs=491/436/444 < 1500`，`renderMsAttr=26/25/25`，FCP 348/296/296 ms，最长长任务 96/95/93 ms，80 个节点 DOM 齐全且 `visibleAtNodes=80`、`visibleAfterSettle=80`，`consoleErrors=[]`。

### AC2

**执行命令**

```bash
cd H:/ExamGraph/apps/web && node --input-type=module - < ../../.tmp/workflow/qa-media02-web10-r2/web10-ac2.mjs
```

**真实输出**

```text
{
  "goldenNodes": 50,
  "goldenEdges": 59,
  "layout": {
    "canvas": {
      "x": 224,
      "y": 153,
      "right": 1418,
      "bottom": 695,
      "w": 1194,
      "h": 542
    },
    "transform": "translate(202.857px, 20.4206px) scale(0.298287)",
    "total": 50,
    "visibleCount": 50,
    "targetBoxes": [
      {
        "id": "n-router",
        "x": 575,
        "y": 626,
        "right": 626,
        "bottom": 647,
        "visible": true
      },
      {
        "id": "n-distance-vector",
        "x": 650,
        "y": 331,
        "right": 700,
        "bottom": 351,
        "visible": true
      },
      {
        "id": "n-arp",
        "x": 1088,
        "y": 644,
        "right": 1139,
        "bottom": 665,
        "visible": true
      }
    ],
    "offscreen": []
  },
  "groups": [
    {
      "nodeId": "n-router",
      "expected": {
        "upstream": [
          "n-internetwork",
          "n-l2-switch"
        ],
        "downstream": [
          "n-acl",
          "n-autonomous-system",
          "n-distance-vector",
          "n-encapsulation",
          "n-link-state",
          "n-mpls",
          "n-ospf-overview",
          "n-vrrp"
        ],
        "highlighted": [
          "n-acl",
          "n-autonomous-system",
          "n-distance-vector",
          "n-encapsulation",
          "n-internetwork",
          "n-l2-switch",
          "n-link-state",
          "n-mpls",
          "n-ospf-overview",
          "n-router",
          "n-vrrp"
        ]
      },
      "actual": [
        "n-acl",
        "n-autonomous-system",
        "n-distance-vector",
        "n-encapsulation",
        "n-internetwork",
        "n-l2-switch",
        "n-link-state",
        "n-mpls",
        "n-ospf-overview",
        "n-router",
        "n-vrrp"
      ],
      "setEqual": true,
      "selectedNodeAttr": "n-router",
      "selectedAttr": "true",
      "dimmedCount": 39,
      "clickError": null
    },
    {
      "nodeId": "n-distance-vector",
      "expected": {
        "upstream": [
          "n-internetwork",
          "n-l2-switch",
          "n-router"
        ],
        "downstream": [
          "n-rip"
        ],
        "highlighted": [
          "n-distance-vector",
          "n-internetwork",
          "n-l2-switch",
          "n-rip",
          "n-router"
        ]
      },
      "actual": [
        "n-distance-vector",
        "n-internetwork",
        "n-l2-switch",
        "n-rip",
        "n-router"
      ],
      "setEqual": true,
      "selectedNodeAttr": "n-distance-vector",
      "selectedAttr": "true",
      "dimmedCount": 45,
      "clickError": null
    },
    {
      "nodeId": "n-arp",
      "expected": {
        "upstream": [
          "n-encapsulation",
          "n-internetwork",
          "n-ipv4-address",
          "n-l2-switch",
          "n-next-hop",
          "n-route-determine",
          "n-router",
          "n-subnet-mask",
          "n-tcpip-stack"
        ],
        "downstream": [
          "n-arp-security",
          "n-gratuitous-arp",
          "n-proxy-arp"
        ],
        "highlighted": [
          "n-arp",
          "n-arp-security",
          "n-encapsulation",
          "n-gratuitous-arp",
          "n-internetwork",
          "n-ipv4-address",
          "n-l2-switch",
          "n-next-hop",
          "n-proxy-arp",
          "n-route-determine",
          "n-router",
          "n-subnet-mask",
          "n-tcpip-stack"
        ]
      },
      "actual": [
        "n-arp",
        "n-arp-security",
        "n-encapsulation",
        "n-gratuitous-arp",
        "n-internetwork",
        "n-ipv4-address",
        "n-l2-switch",
        "n-next-hop",
        "n-proxy-arp",
        "n-route-determine",
        "n-router",
        "n-subnet-mask",
        "n-tcpip-stack"
      ],
      "setEqual": true,
      "selectedNodeAttr": "n-arp",
      "selectedAttr": "true",
      "dimmedCount": 37,
      "clickError": null
    }
  ],
  "consoleErrors": [],
  "ok": true
}
```

**判定**：PASS。金标 50 节点 `visibleCount=50`、`offscreen=[]`；3 个节点（`n-router`、`n-distance-vector`、`n-arp`）真实点击均无错误，`selectedNodeAttr` 与 `selectedAttr` 正确，`setEqual=true` 3/3，退暗节点数分别为 39/45/37，`consoleErrors=[]`，`ok=true`。

### AC3

**执行命令**

```bash
cd H:/ExamGraph/apps/web && node --input-type=module - < ../../.tmp/workflow/qa-media02-web10-r2/web10-ac3.mjs
```

**真实输出**

```text
{
  "afterClick": {
    "label": "after click c",
    "level": "node",
    "selectedNodeAttr": "c",
    "nodeCount": 6,
    "cSelected": "true",
    "cHighlighted": "true",
    "highlighted": [
      "a",
      "b",
      "c",
      "e"
    ]
  },
  "chapterLevel": {
    "label": "chapter level",
    "level": "chapter",
    "selectedNodeAttr": "c",
    "nodeCount": 2,
    "cSelected": null,
    "cHighlighted": null,
    "highlighted": [
      "chapter:ch2"
    ],
    "chapters": [
      {
        "id": "chapter:ch1",
        "selected": "false",
        "containsSelected": "false",
        "weight": "100",
        "mastery": "0.15"
      },
      {
        "id": "chapter:ch2",
        "selected": "true",
        "containsSelected": "true",
        "weight": "200",
        "mastery": "0.15"
      }
    ]
  },
  "backToSection": {
    "label": "back to section level",
    "level": "node",
    "selectedNodeAttr": "c",
    "nodeCount": 6,
    "cSelected": "true",
    "cHighlighted": "true",
    "highlighted": [
      "a",
      "b",
      "c",
      "e"
    ]
  },
  "drilled": {
    "label": "drilled into ch2",
    "level": "node",
    "selectedNodeAttr": "c",
    "nodeCount": 4,
    "cSelected": "true",
    "cHighlighted": "true",
    "highlighted": [
      "c",
      "e"
    ]
  },
  "clearedFocus": {
    "label": "clear focus back to all",
    "level": "node",
    "selectedNodeAttr": "c",
    "nodeCount": 6,
    "cSelected": "true",
    "cHighlighted": "true",
    "highlighted": [
      "a",
      "b",
      "c",
      "e"
    ]
  },
  "chapterAgain": {
    "label": "chapter level again",
    "level": "chapter",
    "selectedNodeAttr": "c",
    "nodeCount": 2,
    "cSelected": null,
    "cHighlighted": null,
    "highlighted": [
      "chapter:ch2"
    ]
  },
  "sectionAgain": {
    "label": "section level again",
    "level": "node",
    "selectedNodeAttr": "c",
    "nodeCount": 6,
    "cSelected": "true",
    "cHighlighted": "true",
    "highlighted": [
      "a",
      "b",
      "c",
      "e"
    ]
  },
  "ok": true,
  "consoleErrors": []
}
```

**判定**：PASS。`afterClick`、`backToSection`、`drilled`、`clearedFocus`、`sectionAgain` 中 `c` 均 `cSelected="true"`、`cHighlighted="true"`，`selectedNodeAttr="c"`；`chapterLevel`/`chapterAgain` 中 `chapter:ch2` `selected="true"`/`containsSelected="true"`；高亮集合在完整视图为 `[a,b,c,e]`、下钻 `ch2` 为 `[c,e]`；`ok=true`、`consoleErrors=[]`。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify`（含 PG 集成门控） | PASS（退出码 0） | 同基线完整原文归档于 `qa_reports/MEDIA-02-round2.md` §七.1；日志 `.tmp/workflow/qa-media02-web10-r2/verify.log` |
| `pnpm schema:check` | PASS（32/32 一致） | `qa_reports/MEDIA-02-round2.md` §七.2；日志 `.tmp/workflow/qa-media02-web10-r2/schema-check.log` |
| 本 feature 公开契约 | PASS | 仅新增 `@vue-flow/core@1.48.2`、`elkjs@0.12.2` 运行时依赖与 `Graph.vue`/`Aggregate.ts` 内部实现；`packages/schema`、`apps/api`、`packages/engine` 零 diff；路由 `/c/:id/graph`（name `graph`）路径/名称不变，组件由占位 `GraphView.vue` 换为 `Graph.vue`，`ListView.vue` 换为 `TierList.vue`，无残留引用（§七.1/七.2） |
| 无密钥入库 | PASS | 同基线扫描 `NO_SECRET_MATCHES`（`qa_reports/MEDIA-02-round2.md` §七.3）；`git status` 无 `.env`/凭据文件（§七.2） |
| ADR-3 包边界 | PASS | `pnpm verify` 中 `check:boundaries` 88 文件 0 违规（`qa_reports/MEDIA-02-round2.md` §七.1）；`packages/media` 非边界包，前端新增代码无 Node 内置导入 |
| 依赖/许可（负责人批准项） | PASS | `@vue-flow/core@1.48.2`、`elkjs@0.12.2` 已安装且与 lockfile 一致；MIT 与 `EPL-2.0 OR GPL-3.0-or-later`，包内 LICENSE/LICENSE.md 存在；`docs/upstream-reuse.md` 已记录批准日期、传递依赖与 deprecated 说明（§七.1） |
| Playwright e2e（补充） | PASS（全量 22 passed，含 WEB-10 AC1/AC2/金标回归/AC3 4 条） | `qa_reports/MEDIA-02-round2.md` §七.4；日志 `.tmp/workflow/qa-media02-web10-r2/web-e2e.log` |

### 七.1 依赖安装与许可核对原文

**执行命令**

```bash
cd H:/ExamGraph
{
echo '$ pnpm --filter @examgraph/web list --depth 0'; pnpm --filter @examgraph/web list --depth 0;
echo; echo '$ dependency versions/licenses';
for d in "node_modules/.pnpm/@vue-flow+core@1.48.2_vue@3.5.47_typescript@5.9.3_/node_modules/@vue-flow/core" "node_modules/.pnpm/elkjs@0.12.2/node_modules/elkjs"; do
  node -e "const p=require('./$d/package.json'); console.log(p.name+'@'+p.version, 'license='+p.license, 'peer='+JSON.stringify(p.peerDependencies||{}), 'deprecated='+(p.deprecated?'yes':'no'));";
  ls "$d" | grep -i -E 'LICENSE|NOTICE' | sed "s|^|  license-file: |";
done
} > .tmp/workflow/qa-media02-web10-r2/deps-audit.log 2>&1
```

**真实输出**

```text
$ pnpm --filter @examgraph/web list --depth 0
Legend: production dependency, optional only, dev only

@examgraph/web@0.1.0 H:\ExamGraph\apps\web (PRIVATE)
│
│   dependencies:
├── @examgraph/engine@link:../../packages/engine
├── @examgraph/schema@link:../../packages/schema
├── @vue-flow/core@1.48.2
├── elkjs@0.12.2
├── naive-ui@2.45.3
├── pinia@4.1.0
├── vue@3.5.47
├── vue-router@5.6.1
│
│   devDependencies:
├── @playwright/test@1.66.0
├── @vitejs/plugin-vue@6.1.1
├── @vue/test-utils@2.4.6
├── jsdom@28.0.0
├── typescript@5.9.3
├── vite@8.4.1
├── vitest@5.1.2
└── vue-tsc@3.4.1

16 packages

$ dependency versions/licenses
@vue-flow/core@1.48.2 license=MIT peer={"vue":"^3.3.0"} deprecated=no
  license-file: LICENSE
elkjs@0.12.2 license=EPL-2.0 OR GPL-3.0-or-later peer={} deprecated=no
  license-file: LICENSE.md
```

### 七.2 路由 / 旧占位引用 / 基线核对原文

**执行命令**

```bash
cd H:/ExamGraph
{
echo '$ git status -sb'; git status -sb;
echo '$ git diff -- apps/web/src/router/index.ts'; git diff -- apps/web/src/router/index.ts;
echo '$ grep -rn "GraphView\|ListView" apps/web/src apps/web/e2e'; grep -rn "GraphView\|ListView" apps/web/src apps/web/e2e || echo 'NO_OLD_VIEW_REFS';
echo '$ git status --porcelain -- packages/schema apps/api packages/engine'; git status --porcelain -- packages/schema apps/api packages/engine 2>/dev/null;
} > .tmp/workflow/qa-media02-web10-r2/web10-contract-audit.log 2>&1
```

**真实输出**

```text
$ git status -sb
## dev...origin/dev [ahead 9]
 M apps/web/e2e/mock-api-server.mjs
 M apps/web/package.json
 M apps/web/src/api/client.test.ts
 M apps/web/src/api/client.ts
 M apps/web/src/router/index.ts
 M apps/web/src/testing/fake-api.ts
 D apps/web/src/views/GraphView.vue
 D apps/web/src/views/ListView.vue
 M docs/upstream-reuse.md
 M packages/media/src/index.ts
 M pnpm-lock.yaml
 M pnpm-workspace.yaml
?? apps/web/e2e/web10.spec.ts
?? apps/web/e2e/web14.spec.ts
?? apps/web/src/components/graph/
?? apps/web/src/lib/tiers.test.ts
?? apps/web/src/lib/tiers.ts
?? apps/web/src/views/Graph.test.ts
?? apps/web/src/views/Graph.vue
?? apps/web/src/views/TierList.test.ts
?? apps/web/src/views/TierList.vue
?? packages/media/src/script.test.ts
?? packages/media/src/script.ts
?? qa_reports/MEDIA-02-round1.md
?? qa_reports/WEB-10-round1.md
?? qa_reports/WEB-14-round1.md
$ git diff -- apps/web/src/router/index.ts
diff --git a/apps/web/src/router/index.ts b/apps/web/src/router/index.ts
index 7df00d7..6691731 100644
--- a/apps/web/src/router/index.ts
+++ b/apps/web/src/router/index.ts
@@ -7,16 +7,16 @@ import {
 } from 'vue-router';
 
 import EvalView from '../views/EvalView.vue';
-import GraphView from '../views/GraphView.vue';
+import Graph from '../views/Graph.vue';
 import HomeView from '../views/HomeView.vue';
 import ImportProgress from '../views/ImportProgress.vue';
 import LearnView from '../views/LearnView.vue';
-import ListView from '../views/ListView.vue';
 import CourseNew from '../views/CourseNew.vue';
 import PlanView from '../views/Plan.vue';
 import Quiz from '../views/Quiz.vue';
 import SettingsView from '../views/SettingsView.vue';
 import Setup from '../views/Setup.vue';
+import TierList from '../views/TierList.vue';
 
 /** §6.1 的 11 条路由 */
 export const routes: RouteRecordRaw[] = [
@@ -27,8 +27,8 @@ export const routes: RouteRecordRaw[] = [
   { path: '/c/:id/quiz', name: 'quiz', component: Quiz },
   { path: '/c/:id/plan', name: 'plan', component: PlanView },
   { path: '/c/:id/learn/:nodeId', name: 'learn', component: LearnView },
-  { path: '/c/:id/graph', name: 'graph', component: GraphView },
-  { path: '/c/:id/list', name: 'list', component: ListView },
+  { path: '/c/:id/graph', name: 'graph', component: Graph },
+  { path: '/c/:id/list', name: 'list', component: TierList },
   { path: '/c/:id/settings', name: 'settings', component: SettingsView },
   { path: '/eval', name: 'eval', component: EvalView },
 ];
$ grep -rn "GraphView\|ListView" apps/web/src apps/web/e2e
NO_OLD_VIEW_REFS
$ git status --porcelain -- packages/schema apps/api packages/engine
```

## 八、规格疑问与观察（可选）

1. **"金标 3 个节点"未指明具体节点**：`feature_list.json` WEB-10 AC2 写 `对金标 3 个节点断言集合相等`，未给出节点 ID 列表。本轮沿用代表性节点 `n-router`、`n-distance-vector`、`n-arp`，并先以独立 BFS 核对 3/3 集合一致、再在真实金标页面逐一点击验证。如需指定节点，请负责人补充清单。
2. **80 节点可见性**：round 1 观察到的 `min-zoom=0.15` 导致仅 32/80 可见的问题已随 `min-zoom=0.02` 与 ELK 后 fitView 修复，本轮首屏与稳定后均 80/80 可见。
3. **§6.6 "边默认 15% 透明"**：实现中无选中时边 `opacity: 0.35`、有选中时非高亮边 `0.08`、高亮边 `1`；与字面 15% 仍不一致，但不在本轮三条 AC 判定范围内，建议负责人后续 UI 复核时明确该视觉参数。

## 九、结论摘要

WEB-10 round 2 总判定 **PASS**：AC1（80 节点首屏 436–491 ms < 1.5 s，80/80 可见）、AC2（金标 50 节点 50/50 可见，3 个节点真实点击高亮集合与独立 BFS 3/3 相等）、AC3（章级/节级切换与下钻往返选中态不丢失）全部通过；批次附加检查全过（`pnpm verify` 退出 0、`pnpm schema:check` 32/32、边界 0 违规、无密钥、依赖许可与批准记录齐全、e2e 22 passed）。无阻塞项，可按流程归档并提交。
