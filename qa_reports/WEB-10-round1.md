# 验收报告 · WEB-10

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | WEB-10 |
| feature_title | 依赖画布：Vue Flow + elkjs，章级聚合、点击节点高亮上下游、权重/掌握度视觉通道。 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-21 / T9** |
| 报告生成时间 | 2026-12-21 21:21 |
| 代码基线 | dev HEAD `824d2051866266076f1174f8436ae64572eaa855` + 当前工作区候选变更（`git diff --name-status` 与 `git ls-files --others --exclude-standard` 原文见 `.tmp/workflow/qa-media02-web10-web14/contract-audit.log`；已核对 `packages/schema`、`apps/api`、`packages/engine` 零差异）。验收方只写 `.tmp/workflow/qa-media02-web10-web14/` 下的临时脚本/日志与本批 3 份报告，未修改候选源码、测试断言或规格。 |
| 验收方 | QA-MEDIA02-WEB10-WEB14-R1（独立验收子代理，全新上下文，未参与实现） |
| 判定 | **FAIL** |

## 二、验收结果

**总判定：`FAIL`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 80 节点画布 3 次新上下文浏览器加载：墙钟 442/408/438 ms，`data-render-ms` 24/23/27 ms，DOMContentLoaded 295.8/266.3/274.8 ms，FCP 316/288/300 ms，最长长任务 87/89/94 ms，均 < 1.5 s；80 个节点 DOM 全部生成，console error 0（§六 AC1）。 |
| AC2 | FAIL | 纯函数 `computeHighlight` 对金标 3 个节点（`n-router`/`n-distance-vector`/`n-arp`）与独立 BFS 集合相等（3/3）；但金标 50 节点浏览器页面在异步 ELK 布局应用后（约 0.5–1.2 s）视口未重算，仅 32/50 节点留在画布内，`n-router`（y=835）与 `n-arp`（y=859）落到画布底边 695 之外，真实点击超时/不生效，无法完成"点击金标节点高亮正确上下游集合"（§六 AC2a/AC2b）。 |
| AC3 | PASS | 6 节点夹具上点击 `c` 高亮 `[a,b,c,e]`；切章级后 `data-selected-node` 与含选中节点的 `chapter:ch2` 保持选中，切回节级/下钻 `ch2`（4 节点）/清除聚焦后 `c` 始终保持 `data-selected=true`、`data-highlighted=true`，高亮集合恢复 `[a,b,c,e]`（§六 AC3）。 |

> 总判定规则：AC1/AC3 与批次附加检查通过；AC2 为 FAIL → 总判定 `FAIL`。

## 三、通过 / 失败原因

### AC2 失败
- **期望**：在主金标图上可点击 3 个节点（`n-router`、`n-distance-vector`、`n-arp`），点击后只高亮对应上游先修链与下游直接解锁集合，3 组集合与独立计算的上下游集合相等（AC 检查：`对金标 3 个节点断言集合相等`）。
- **实际**：
  - 纯函数层面：`golden-highlight-probe.ts` 以独立 BFS（hard∪soft 为依赖，related 不参与）对 3 个金标节点得到：
    - `n-router` 上游 `[n-internetwork,n-l2-switch]`、下游 `[n-acl,n-autonomous-system,n-distance-vector,n-encapsulation,n-link-state,n-mpls,n-ospf-overview,n-vrrp]`，高亮 11 节点，与 `computeHighlight` 一致；
    - `n-distance-vector` 上游 `[n-internetwork,n-l2-switch,n-router]`、下游 `[n-rip]`，高亮 5 节点，一致；
    - `n-arp` 上游 9 节点、下游 `[n-arp-security,n-gratuitous-arp,n-proxy-arp]`，高亮 13 节点，一致（§六 AC2a）。
  - 浏览器交互层面：以真实金标 `data/presets/tcpip-routing-2026/graph.json`（50 节点/59 边）驱动 `Graph.vue`，节点全部进入 DOM 后初始视口 `translate(54px,65.5062px) scale(0.406145)` 内 50/50 节点可见；约 0.5 s 后 `elkjs` 异步布局经 `applyElk` 写入新坐标（如 `n-router` 从 `translate(500px,0px)` 变为 `translate(494px,1516.25px)`），但 `.vue-flow__transformationpane` 仍保持旧视口变换，1.2 s 后仅 32/50 节点与画布相交：`n-router` 盒子 `y=835..863`、`n-arp` 盒子 `y=859..887`，均越过画布下边界 `bottom=695` 并被 `overflow:hidden` 裁剪（`n-distance-vector` 仍可见 `y=433..461`）。对 `n-router` 的真实 Playwright 点击 3000 ms 超时（`app-shell` 拦截指针事件），`force:true` 点击后 `data-selected-node` 仍为空串 `""`（§六 AC2b）。因此"点击金标 3 个节点断言集合相等"在真实页面不可完成。
  - 候选自带 e2e `web10.spec.ts` 使用 mock 6 节点 `c_graph`（ELK 后布局仍在视口内）所以通过，未覆盖金标 50 节点/较大图场景。
- **定位**：`apps/web/src/views/Graph.vue:136-145` `applyElk()` 将异步 `elkjs` 坐标并入 `positions` 后没有调用 Vue Flow 的 `fitView`/重算视口；`apps/web/src/views/Graph.vue:147-154` `recomputeLayout()` 只用 `fallbackLayout` 设置初始 positions；模板 `Graph.vue:407` 仅有 `:fit-view-on-init="true"`（只在首次挂载按 fallback 坐标 fit），全文无 `useVueFlow`/`fitView` 调用（`grep -n "fitView\|useVueFlow" apps/web/src/views/Graph.vue` 无输出）。此外 `:min-zoom="0.15"`（408 行）使 80 节点长链无法完整 fit，AC1 探针中初始仅 32/80 节点落在 1194×542 画布内（34/80 after 1s）。
- **影响范围**：主金标 50 节点及更大图在异步 ELK 布局落地后部分节点不可见、不可点击，依赖画布点击高亮上下游/选中流程失败；影响 WEB-10 AC2，并使基于金标的交互验收（含 AC3 在金标上的可达性）不可用；不影响其他 feature 的独立 AC，但 GATE-01/后续学习路径会受画布可用性影响。
- **严重级别**：P0（核心 P0 画布交互在金标上不可用，阻断 WEB-10 验收）。

## 四、复现步骤

> 环境：Windows 11 + Git Bash；Node v22.20.0；pnpm 11.1.3；Playwright Chromium 已安装于本机缓存。工作目录 `H:/ExamGraph`。脚本位于 `.tmp/workflow/qa-media02-web10-web14/`。

```bash
# 0) 启动候选 Vite（4273）与仓库既有 mock API（4274），另开两个终端或后台运行
cd H:/ExamGraph/apps/web && pnpm dev --host 127.0.0.1 --port 4273 --strictPort &
cd H:/ExamGraph/apps/web && node e2e/mock-api-server.mjs &
curl -s http://127.0.0.1:4274/health

# 1) AC1：3 次新上下文加载 80 节点画布，采集 Performance/PerformanceObserver/CDP 指标与可见节点
cd H:/ExamGraph/apps/web && node --input-type=module - < ../../.tmp/workflow/qa-media02-web10-web14/web10-ac1-probe.mjs

# 2a) AC2 纯函数：金标 3 节点集合与独立 BFS 比对
cd H:/ExamGraph && pnpm exec tsx .tmp/workflow/qa-media02-web10-web14/golden-highlight-probe.ts

# 2b) AC2 浏览器：金标 50 节点页面在异步 ELK 布局后统计可见节点并点击 n-router（预期退出码 2：点击失败）
cd H:/ExamGraph/apps/web && node --input-type=module - < ../../.tmp/workflow/qa-media02-web10-web14/web10-golden-ui.mjs; echo "GOLDEN_UI_EXIT=$?"

# 3) AC3：6 节点夹具选中 c 后章级/节级切换、下钻 ch2、清除聚焦的选中态与高亮比对
cd H:/ExamGraph/apps/web && node --input-type=module - < ../../.tmp/workflow/qa-media02-web10-web14/web10-ac3.mjs
```

**复现稳定性**：每次必现。AC1 与 AC3 脚本退出码 0；AC2a 退出码 0；AC2b 退出码 2（`n-router` 点击 3000ms 超时，`force` 点击也未选中）。ELK 坐标应用耗时在约 300–600 ms（探针等待 1200 ms 后稳定为 32/50 可见，重复运行一致）。

**最小复现数据**：金标图 `data/presets/tcpip-routing-2026/graph.json`（50 节点、59 边；SHA-256 `7021e4e4b11a756c7ff3297b99b1d8d35f4437d59e34e50e4abbbe299458ca57`）；80 节点夹具为 mock API 的 `c_big`（80 节点/80 边）；6 节点夹具为 mock API 的 `c_graph`（6 节点/6 边）。

## 五、解决方案

**修复方案 A（推荐）：异步布局应用后重算视口并保证可点击**
- 改动文件：`apps/web/src/views/Graph.vue`（必要时 `apps/web/src/components/graph/Aggregate.ts` 与 e2e mock）
- 改动内容：
  1. 在 `Graph.vue` 使用 `const { fitView } = useVueFlow()`（或 `VueFlow` 组件 ref 暴露的方法）；在 `applyElk` 的第 140 行合并 `elkPositions` 后，`await nextTick()` 并调用 `fitView({ padding: 0.1, duration: 0 })`（仅当 token 仍为最新且用户尚未手动平移/缩放，避免覆盖用户视口）。
  2. 或在 ELK 布局 ready 前保持 loading/占位，布局完成后再一次性渲染并 fitView；保证首屏 fallback 与异步坐标切换不会把节点甩出画布。
  3. 调整 `:min-zoom` 或布局策略，使 50/80 节点图在 1194×542 画布内可完整 fit（当前 0.15 下限导致 80 节点长链只有 32–34/80 可见；可降低 min-zoom 至 0.05 或对过宽层次做换行/聚合）。
  4. 增加回归 e2e：用主金标 50 节点图（可 route mock `graph.json`）断言 ELK 布局稳定后所有（或目标 3 个）节点与画布相交且可点击，点击 `n-router`/`n-distance-vector`/`n-arp` 后 `data-highlighted` 集合与期望相等；同时保留现有 `c_graph`/`c_big` 用例。
- 关键代码（示意）：
  ```ts
  const { fitView } = useVueFlow();
  function applyElk(token: number, nodes: readonly LayoutNode[], edges: readonly LayoutEdge[]): void {
    void layoutWithElk(nodes, edges)
      .then(async (elkPositions) => {
        if (token !== layoutToken.value || elkPositions.size === 0) return;
        positions.value = { ...positions.value, ...Object.fromEntries(elkPositions) };
        await nextTick();
        if (token === layoutToken.value) void fitView({ padding: 0.1, duration: 0 });
      })
      .catch(() => {});
  }
  ```
- 回归风险：`fitView` 可能在用户已缩放/平移后重置视口，需 `userInteracted` 标记或仅首次布局调用；`applyElk` 的 token 竞态需保留；首屏性能 AC1 需复测（fitView 在异步布局后执行，不应阻塞首次渲染，但需验证 <1.5s 与最长任务）；章级/节级切换与下钻时的视口行为需回归 AC3。
- 预计工作量：3–5 小时（含金标 e2e 守卫与 80 节点可见性）。
- **验收复跑清单**：WEB-10 AC2（主失败）、AC1（时间/可见性）、AC3（切换/下钻选中态）；并复跑 `pnpm --filter @examgraph/web test:e2e` 与全量 `pnpm verify`。

**无需修复项**：AC1 耗时通过（可见性观察见 §八）；AC3 状态保持逻辑通过，但修复 AC2 布局后需在金标路径上重新验证 AC3。

## 六、证据附录

### AC1

**执行命令**

```bash
cd H:/ExamGraph/apps/web && node --input-type=module - < ../../.tmp/workflow/qa-media02-web10-web14/web10-ac1-probe.mjs
```

**真实输出**

```text
{
  "runs": [
    {
      "run": 1,
      "wallMs": 442,
      "renderMsAttr": 24,
      "domContentLoadedMs": 295.8,
      "loadEventEndMs": 311.5,
      "nowAfterNodesMs": 460.6,
      "paints": [
        {
          "name": "first-paint",
          "startTime": 316
        },
        {
          "name": "first-contentful-paint",
          "startTime": 316
        }
      ],
      "nodeCount": 80,
      "visibleAtFirstNodes": 32,
      "transformAtFirstNodes": "translate(-892px, 264.9px) scale(0.15)",
      "longTaskCount": 2,
      "maxLongTaskMs": 87,
      "cdpMetrics": {
        "TaskDurationMs": 281.2,
        "ScriptDurationMs": 90.3,
        "LayoutDurationMs": 17.7,
        "RecalcStyleDurationMs": 4.4,
        "Nodes": 3009
      },
      "after1s": {
        "visibleAfter1s": 34,
        "transformAfter1s": "translate(-892px, 264.9px) scale(0.15)",
        "sampleFirst": [
          {
            "id": "b1",
            "x": -665,
            "y": 420,
            "right": -640,
            "bottom": 430
          },
          {
            "id": "b2",
            "x": -629,
            "y": 422,
            "right": -604,
            "bottom": 432
          }
        ],
        "sampleLast": [
          {
            "id": "b79",
            "x": 2155,
            "y": 422,
            "right": 2180,
            "bottom": 432
          },
          {
            "id": "b80",
            "x": 2191,
            "y": 420,
            "right": 2216,
            "bottom": 430
          }
        ],
        "canvas": {
          "x": 224,
          "y": 153,
          "w": 1194,
          "h": 542
        }
      },
      "consoleErrors": []
    },
    {
      "run": 2,
      "wallMs": 408,
      "renderMsAttr": 23,
      "domContentLoadedMs": 266.3,
      "loadEventEndMs": 281.2,
      "nowAfterNodesMs": 426.7,
      "paints": [
        {
          "name": "first-paint",
          "startTime": 288
        },
        {
          "name": "first-contentful-paint",
          "startTime": 288
        }
      ],
      "nodeCount": 80,
      "visibleAtFirstNodes": 32,
      "transformAtFirstNodes": "translate(-892px, 264.9px) scale(0.15)",
      "longTaskCount": 2,
      "maxLongTaskMs": 89,
      "cdpMetrics": {
        "TaskDurationMs": 275.5,
        "ScriptDurationMs": 90.9,
        "LayoutDurationMs": 17.1,
        "RecalcStyleDurationMs": 4.2,
        "Nodes": 3009
      },
      "after1s": {
        "visibleAfter1s": 34,
        "transformAfter1s": "translate(-892px, 264.9px) scale(0.15)",
        "sampleFirst": [
          {
            "id": "b1",
            "x": -665,
            "y": 420,
            "right": -640,
            "bottom": 430
          },
          {
            "id": "b2",
            "x": -629,
            "y": 422,
            "right": -604,
            "bottom": 432
          }
        ],
        "sampleLast": [
          {
            "id": "b79",
            "x": 2155,
            "y": 422,
            "right": 2180,
            "bottom": 432
          },
          {
            "id": "b80",
            "x": 2191,
            "y": 420,
            "right": 2216,
            "bottom": 430
          }
        ],
        "canvas": {
          "x": 224,
          "y": 153,
          "w": 1194,
          "h": 542
        }
      },
      "consoleErrors": []
    },
    {
      "run": 3,
      "wallMs": 438,
      "renderMsAttr": 27,
      "domContentLoadedMs": 274.8,
      "loadEventEndMs": 293.3,
      "nowAfterNodesMs": 463.9,
      "paints": [
        {
          "name": "first-paint",
          "startTime": 300
        },
        {
          "name": "first-contentful-paint",
          "startTime": 300
        }
      ],
      "nodeCount": 80,
      "visibleAtFirstNodes": 32,
      "transformAtFirstNodes": "translate(-892px, 264.9px) scale(0.15)",
      "longTaskCount": 3,
      "maxLongTaskMs": 94,
      "cdpMetrics": {
        "TaskDurationMs": 311.3,
        "ScriptDurationMs": 95.8,
        "LayoutDurationMs": 21.2,
        "RecalcStyleDurationMs": 4.7,
        "Nodes": 3009
      },
      "after1s": {
        "visibleAfter1s": 34,
        "transformAfter1s": "translate(-892px, 264.9px) scale(0.15)",
        "sampleFirst": [
          {
            "id": "b1",
            "x": -665,
            "y": 420,
            "right": -640,
            "bottom": 430
          },
          {
            "id": "b2",
            "x": -629,
            "y": 422,
            "right": -604,
            "bottom": 432
          }
        ],
        "sampleLast": [
          {
            "id": "b79",
            "x": 2155,
            "y": 422,
            "right": 2180,
            "bottom": 432
          },
          {
            "id": "b80",
            "x": 2191,
            "y": 420,
            "right": 2216,
            "bottom": 430
          }
        ],
        "canvas": {
          "x": 224,
          "y": 153,
          "w": 1194,
          "h": 542
        }
      },
      "consoleErrors": []
    }
  ]
}
```

**判定**：PASS。3 次加载 `wallMs=442/408/438 < 1500`，`renderMsAttr=24/23/27`，FCP 316/288/300 ms，最长长任务 87/89/94 ms，80 节点 DOM 齐全，console error 0。观察：`visibleAtFirstNodes=32`、`visibleAfter1s=34`（`min-zoom=0.15` 导致长链两端在画布外），非耗时失败，见 §五/§八。

### AC2

#### AC2a：金标 3 节点集合（纯函数）

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx .tmp/workflow/qa-media02-web10-web14/golden-highlight-probe.ts
```

**真实输出**

```text
{
  "goldenGraph": "data/presets/tcpip-routing-2026/graph.json",
  "nodes": 50,
  "edges": 59,
  "selected": 3,
  "allMatch": true,
  "rows": [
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
      "actual": {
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
        ],
        "edges": [
          "e-n-internetwork-n-l2-switch-hard",
          "e-n-l2-switch-n-router-hard",
          "e-n-router-n-encapsulation-hard",
          "e-n-router-n-distance-vector-hard",
          "e-n-router-n-link-state-hard",
          "e-n-router-n-autonomous-system-hard",
          "e-n-link-state-n-ospf-overview-hard",
          "e-n-router-n-acl-hard",
          "e-n-router-n-mpls-hard",
          "e-n-router-n-vrrp-hard",
          "e-n-router-n-ospf-overview-hard"
        ]
      },
      "match": true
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
      "actual": {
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
        ],
        "edges": [
          "e-n-internetwork-n-l2-switch-hard",
          "e-n-l2-switch-n-router-hard",
          "e-n-router-n-distance-vector-hard",
          "e-n-distance-vector-n-rip-hard"
        ]
      },
      "match": true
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
      "actual": {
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
        ],
        "edges": [
          "e-n-internetwork-n-l2-switch-hard",
          "e-n-l2-switch-n-router-hard",
          "e-n-router-n-encapsulation-hard",
          "e-n-encapsulation-n-tcpip-stack-hard",
          "e-n-tcpip-stack-n-ipv4-address-hard",
          "e-n-ipv4-address-n-subnet-mask-hard",
          "e-n-subnet-mask-n-route-determine-hard",
          "e-n-route-determine-n-next-hop-hard",
          "e-n-next-hop-n-arp-hard",
          "e-n-arp-n-proxy-arp-soft",
          "e-n-arp-n-gratuitous-arp-soft",
          "e-n-arp-n-arp-security-soft",
          "e-n-ipv4-address-n-route-determine-hard",
          "e-n-ipv4-address-n-arp-hard"
        ]
      },
      "match": true
    }
  ]
}
```

**判定（AC2a）**：`allMatch=true`，3 个金标节点的 upstream/downstream/highlighted 集合与独立 BFS 完全相等；但 AC2 还要求真实点击节点，见 AC2b。

#### AC2b：金标画布真实点击（浏览器）

**执行命令**

```bash
cd H:/ExamGraph/apps/web && node --input-type=module - < ../../.tmp/workflow/qa-media02-web10-web14/web10-golden-ui.mjs; echo "GOLDEN_UI_EXIT=$?"
```

**真实输出（退出码 `GOLDEN_UI_EXIT=2`）**

```text
{
  "goldenNodes": 50,
  "initial": {
    "label": "immediately after 50 nodes in DOM",
    "canvas": {
      "x": 224,
      "y": 153,
      "right": 1418,
      "bottom": 695,
      "w": 1194,
      "h": 542
    },
    "transform": "translate(54px, 65.5062px) scale(0.406145)",
    "total": 50,
    "visibleCount": 50,
    "targetBoxes": [
      {
        "id": "n-router",
        "x": 482,
        "y": 219,
        "right": 551,
        "bottom": 247,
        "visible": true
      },
      {
        "id": "n-distance-vector",
        "x": 584,
        "y": 262,
        "right": 653,
        "bottom": 290,
        "visible": true
      },
      {
        "id": "n-arp",
        "x": 1193,
        "y": 219,
        "right": 1262,
        "bottom": 247,
        "visible": true
      }
    ],
    "sampleOffscreen": []
  },
  "settled": {
    "label": "after 1200ms (async ELK layout applied)",
    "canvas": {
      "x": 224,
      "y": 153,
      "right": 1418,
      "bottom": 695,
      "w": 1194,
      "h": 542
    },
    "transform": "translate(54px, 65.5062px) scale(0.406145)",
    "total": 50,
    "visibleCount": 32,
    "targetBoxes": [
      {
        "id": "n-router",
        "x": 480,
        "y": 835,
        "right": 549,
        "bottom": 863,
        "visible": false
      },
      {
        "id": "n-distance-vector",
        "x": 581,
        "y": 433,
        "right": 650,
        "bottom": 461,
        "visible": true
      },
      {
        "id": "n-arp",
        "x": 1178,
        "y": 859,
        "right": 1247,
        "bottom": 887,
        "visible": false
      }
    ],
    "sampleOffscreen": [
      {
        "id": "n-internetwork",
        "x": 284,
        "y": 835,
        "right": 353,
        "bottom": 863,
        "visible": false
      },
      {
        "id": "n-l2-switch",
        "x": 382,
        "y": 835,
        "right": 450,
        "bottom": 863,
        "visible": false
      },
      {
        "id": "n-router",
        "x": 480,
        "y": 835,
        "right": 549,
        "bottom": 863,
        "visible": false
      }
    ]
  },
  "clickResult": {
    "ok": false,
    "beforeSelected": "",
    "afterSelected": "",
    "error": "TimeoutError: locator.click: Timeout 3000ms exceeded.\nCall log:\n\u001b[2m  - waiting for locator('[data-testid=\"graph-node\"][data-node-id=\"n-router\"]')\u001b[22m\n\u001b[2m    - locator resolved to <div data-order=\"3\" data-kind=\"node\" data-weight=\"2.6\" data-v-327c8ac5=\"\" data-dimmed=\"false\" data-mastery=\"0.15\" data-selected=\"false\" data-cross-hard-in=\"0\" data-node-id=\"n-router\" data-highlighted=\"true\" data-cross-hard-out=\"0\" data-testid=\"graph-node\" data-contains-selected=\"false\" data-chapter-id=\"ch1-general-routing\" class=\"graph-node-card mastery-red highlighted\">…</div>\u001b[22m\n\u001b[2m  - attempting click action\u001b[22m\n\u001b[2m    2 × waiting for element to be visible, enabled and stable\u001b[22m\n\u001b[2m      - element is visible, enabled and stable\u001b[22m\n\u001b[2m      - scrolling into view if needed\u001b[22m\n\u001b[2m      - done scrolling\u001b[22m\n\u001b[2m      - <div data-v-7a7a37b1=\"\" class=\"n-layout n-layout--static-positioned app-shell\">…</div> intercepts pointer events\u001b[22m\n\u001b[2m    - retrying click action\u001b[22m\n\u001b[2m    - waiting 20ms\u001b[22m"
  },
  "forceResult": {
    "afterForceSelected": ""
  },
  "consoleErrors": []
}
```

**判定**：FAIL。初始 50/50 可见；异步 ELK 布局应用 1.2 s 后仅 32/50 节点在画布内，`n-router`（y 835..863）与 `n-arp`（y 859..887）越出画布下边界 695，真实点击 `n-router` 3000 ms 超时（`app-shell` 拦截），`force:true` 点击后 `afterForceSelected=""`，无法完成金标 3 节点点击高亮验证。

### AC3

**执行命令**

```bash
cd H:/ExamGraph/apps/web && node --input-type=module - < ../../.tmp/workflow/qa-media02-web10-web14/web10-ac3.mjs
```

**真实输出**

```text
{
  "before": {
    "label": "after click c",
    "level": "node",
    "selectedNodeAttr": "c",
    "visibleIds": [
      "a",
      "b",
      "c",
      "d",
      "e",
      "f"
    ],
    "visibleCount": 6,
    "nodeCount": 6,
    "selectedNodeSelected": "true",
    "selectedNodeHighlighted": "true",
    "highlighted": [
      "a",
      "b",
      "c",
      "e"
    ]
  },
  "chapterState": {
    "label": "chapter level",
    "level": "chapter",
    "selectedNodeAttr": "c",
    "visibleIds": [
      "chapter:ch1",
      "chapter:ch2"
    ],
    "visibleCount": 2,
    "nodeCount": 2,
    "selectedNodeSelected": null,
    "selectedNodeHighlighted": null,
    "highlighted": [
      "chapter:ch2"
    ],
    "chapters": [
      {
        "id": "chapter:ch1",
        "selected": "false",
        "containsSelected": "false"
      },
      {
        "id": "chapter:ch2",
        "selected": "true",
        "containsSelected": "true"
      }
    ]
  },
  "afterSection": {
    "label": "back to section level",
    "level": "node",
    "selectedNodeAttr": "c",
    "visibleIds": [
      "a",
      "b",
      "c",
      "d",
      "e",
      "f"
    ],
    "visibleCount": 6,
    "nodeCount": 6,
    "selectedNodeSelected": "true",
    "selectedNodeHighlighted": "true",
    "highlighted": [
      "a",
      "b",
      "c",
      "e"
    ]
  },
  "drilled": {
    "label": "drilled down to ch2",
    "level": "node",
    "selectedNodeAttr": "c",
    "visibleIds": [
      "c",
      "d",
      "e",
      "f"
    ],
    "visibleCount": 4,
    "nodeCount": 4,
    "selectedNodeSelected": "true",
    "selectedNodeHighlighted": "true",
    "highlighted": [
      "c",
      "e"
    ]
  },
  "restored": {
    "label": "clear focus back to all nodes",
    "level": "node",
    "selectedNodeAttr": "c",
    "visibleIds": [
      "a",
      "b",
      "c",
      "d",
      "e",
      "f"
    ],
    "visibleCount": 6,
    "nodeCount": 6,
    "selectedNodeSelected": "true",
    "selectedNodeHighlighted": "true",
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

**判定**：PASS。`before.selectedNodeAttr="c"` 且高亮 `[a,b,c,e]`；章级 `selectedNodeAttr="c"`、`chapter:ch2` `containsSelected="true"`/`selected="true"`；切回节级与下钻 `ch2`（4 节点）及清除聚焦后 `c` 均保持 `selected="true"`/`highlighted="true"`，高亮集合在完整视图恢复 `[a,b,c,e]`。`consoleErrors=[]`。（金标画布可达性缺陷见 AC2b。）

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify`（含 PG 集成门控） | PASS（退出码 0） | 同基线完整原文归档于 `qa_reports/MEDIA-02-round1.md` §七.1；日志 `.tmp/workflow/qa-media02-web10-web14/verify.log` |
| `pnpm schema:check` | PASS（32/32 一致） | `qa_reports/MEDIA-02-round1.md` §七.2 |
| 本 feature 公开契约 | PASS | 仅新增 `@vue-flow/core@1.48.2`、`elkjs@0.12.2` 运行时依赖与 `Graph.vue`/`Aggregate.ts` 内部实现；`packages/schema`、`apps/api`、`packages/engine` 零 diff；路由 `/c/:id/graph` 路径/名称不变（`qa_reports/MEDIA-02-round1.md` §七.3）；`GraphView.vue` 占位删除后无残留引用 |
| 无密钥入库 | PASS | 同基线扫描 `NO_SECRET_MATCHES`（`qa_reports/MEDIA-02-round1.md` §七.3） |
| ADR-3 包边界 | PASS | `pnpm verify` 中 `check:boundaries` 88 文件 0 违规；`packages/media` 非边界包，前端新增代码无 Node 内置导入 |
| 依赖/许可（负责人批准项） | PASS | `pnpm --filter @examgraph/web list --depth 0` 显示 `@vue-flow/core@1.48.2`、`elkjs@0.12.2` 已安装且与 lockfile 一致；MIT 与 `EPL-2.0 OR GPL-3.0-or-later`，包内 LICENSE/LICENSE.md 存在；`docs/upstream-reuse.md` 已记录批准日期、传递依赖（d3 系 ISC、@vueuse MIT、vue-demi 构建许可）与 deprecated 说明（`qa_reports/MEDIA-02-round1.md` §七.4） |
| Playwright e2e（补充） | PASS（全量 21 passed，含 WEB-10 3 条；但使用 6 节点合成夹具，未覆盖金标布局） | `qa_reports/MEDIA-02-round1.md` §七.5 |

## 八、规格疑问与观察（可选）

1. **"金标 3 个节点"未指明具体节点**：`feature_list.json` WEB-10 AC2 写 `对金标 3 个节点断言集合相等`，未给出节点 ID 列表。本轮从主金标 `data/presets/tcpip-routing-2026/graph.json` 选取 `n-router`、`n-distance-vector`、`n-arp` 三个具有代表性的上下游节点，并先以纯函数核对 3/3 集合一致；但真实浏览器点击在金标 50 节点图上失败（≠ 选点错误，而是所有非可见节点均受影响）。如需指定节点，请负责人补充清单。
2. **80 节点"首次渲染"可见范围**：AC1 只约束 `< 1.5 秒`，未要求 80 个节点同时落在视口。本轮实测耗时达标，但 `min-zoom=0.15` 下初始仅 32/80 节点与 1194×542 画布相交（after 1s 34/80）；建议在修复 AC2 时一并将 `min-zoom`/布局策略纳入，避免"已渲染但不可见"。
3. **§6.6 "边默认 15% 透明"**：实现中无选中时边 `opacity: 0.35`、有选中时非高亮边 `0.08`、高亮边 `1`；与"15% 透明"的字面理解（85% 不透明或 15% 不透明）不一致，但不在本轮三条 AC 判定范围内，建议负责人明确该视觉参数并由后续 UI 复核。

## 九、结论摘要

WEB-10 round 1 总判定 **FAIL**：AC1（80 节点首屏耗时 408–442 ms < 1.5 s）与 AC3（6 节点夹具下钻/往返选中态不丢失）通过；AC2 纯函数 3 个金标节点集合 3/3 相等，但真实金标画布在异步 ELK 布局后未重算视口，`n-router`/`n-arp` 被移到画布外不可点击，无法完成金标点击高亮验收判 FAIL。批次附加检查全过（verify 退出 0、schema 32/32、边界 0 违规、无密钥、依赖许可与批准记录齐全）。下一步请按 §五修复 `Graph.vue` 异步布局后的 `fitView`/可见性并补金标 e2e 后开 round 2；修复后复跑 AC1–AC3。
