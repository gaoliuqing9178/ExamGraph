# 验收报告 · ENGINE-11

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | ENGINE-11 |
| feature_title | 敏感性分析：40 次蒙特卡洛，w 与 c 各乘 U(0.8,1.2)，输出稳健必学 / 边界摇摆 / 稳健暂缓三态 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-15 / T5**（按实际验收日 + 排期日记录） |
| 报告生成时间 | 2026-12-15 13:35 |
| 代码基线 | dev HEAD `c49f1a2b92b35c9346fdbc0a4ebfb578fee27614` + 当前工作区待提交候选变更（`git status --porcelain` 原文见 §七；验收期间源码与测试未改动） |
| 验收方 | QA-R1-EAM（未参与实现、全新上下文的独立验收子代理） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 主金标输入跨 10 个独立进程连跑 10 次，结果 JSON SHA256 全部为 `0a38f6492c63c818e26de6746121592c8bff89b8efefbd870912ec909e2dcbe1`，唯一哈希数 1（§六 AC1）。 |
| AC2 | PASS | 120 节点、40 条边、预算 240 的合成输入连跑 5 次，耗时 163.574 / 120.656 / 125.003 / 120.675 / 118.647 ms，全部 < 500 ms（§六 AC2）。 |
| AC3 | PASS | 合成输入实际选中次数 4/40→稳健暂缓、5/40→边界摇摆、35/40→边界摇摆、36/40→稳健必学；主金标 50 节点三态计数 27+13+10=50，耗时 61.552 ms（§六 AC3）。 |

## 三、通过 / 失败原因

全部 AC 达成。AC1 跨进程确定性、AC2 性能门槛、AC3 三态边界与主金标真实分布均有独立执行输出为证；另 `pnpm verify` 退出码 0、32 个 JSON Schema 一致、ADR-3 边界扫描 0 违规。

## 四、复现步骤

环境：Node 22 / pnpm 11 / Windows 11 或 Ubuntu 22.04。

```bash
cd H:/ExamGraph
pnpm install

# AC1：主金标输入，同种子跨 10 个独立进程连跑，计算每次结果 JSON 的 SHA256
{ for i in $(seq 1 10); do pnpm exec tsx -e 'import { readFileSync } from "node:fs"; import { createHash } from "node:crypto"; import { analyzeSensitivity, buildEffectiveGraph } from "./packages/engine/src/index.ts"; import { CourseGraphSchema } from "./packages/schema/src/index.ts"; import { PLAN_PARAM_DEFAULTS } from "./packages/schema/src/user.ts"; const graph=CourseGraphSchema.parse(JSON.parse(readFileSync("data/presets/tcpip-routing-2026/graph.json","utf8"))); const eff=buildEffectiveGraph(graph,{edges:{},addedEdges:[],nodes:{},forcedInclude:[],diagramOverride:{}},{softMode:PLAN_PARAM_DEFAULTS.softMode}); const r=analyzeSensitivity({graph:eff,nodeStates:{},done:[],params:PLAN_PARAM_DEFAULTS,budgetRemaining:180}); console.log("run="+process.argv[1], createHash("sha256").update(JSON.stringify(r)).digest("hex"), "seed="+r.seed, "nodes="+r.nodes.length, "sum="+(r.counts["稳健必学"]+r.counts["边界摇摆"]+r.counts["稳健暂缓"]));' "$i"; done; } | tee .tmp/workflow/qa-r1/engine11-ac1.log; echo "unique_hashes=$(awk '{print $2}' .tmp/workflow/qa-r1/engine11-ac1.log | sort -u | wc -l)"

# AC2：120 节点、40 条边、预算 240，5 次计时
pnpm exec tsx -e 'import { buildEffectiveGraph, analyzeSensitivity } from "./packages/engine/src/index.ts"; import { PLAN_PARAM_DEFAULTS } from "./packages/schema/src/user.ts"; const nodes=Array.from({length:120},(_,i)=>({id:"n"+String(i).padStart(3,"0"),chapterId:"ch",title:"n"+i,summary:"",nodeType:"concept",difficulty:3,pageSpan:{docId:"doc",from:1,to:1},minutes:10+(i%5)*4,weight:{value:1+(i%7),confidence:0.8,shares:{scope:0,exam:0,homework:0,outline:1}},evidence:[{docId:"doc",page:1,blocks:["b"]}],terms:[]})); const edges=Array.from({length:40},(_,i)=>({id:"e"+i,source:"n"+String(i).padStart(3,"0"),target:"n"+String(i+1).padStart(3,"0"),type:"hard",confidence:1,why:"prereq",evidence:[],origin:"rule"})); const graph=buildEffectiveGraph({schemaVersion:2,courseId:"bench",name:"bench",license:"MIT",docs:[],chapters:[{id:"ch",title:"ch",order:0}],nodes,edges,exams:[],scope:[],homework:[],signalSummary:{examCount:0,hasScope:false,hasHomework:false,overallConfidence:"low"}},{edges:{},addedEdges:[],nodes:{},forcedInclude:[],diagramOverride:{}},{softMode:PLAN_PARAM_DEFAULTS.softMode}); const input={graph,nodeStates:{},done:[],params:PLAN_PARAM_DEFAULTS,budgetRemaining:240}; for(let trial=1;trial<=5;trial++){const t0=performance.now(); const r=analyzeSensitivity(input); const ms=performance.now()-t0; console.log("trial="+trial, "elapsedMs="+ms.toFixed(3), "nodes="+r.nodes.length, "selectedTotal="+r.nodes.reduce((s,e)=>s+e.selectedCount,0));}' | tee .tmp/workflow/qa-r1/engine11-ac2.log

# AC3：单节点合成输入，扫描预算得到实际选中 4/40、5/40、35/40、36/40
pnpm exec tsx -e 'import { buildEffectiveGraph, analyzeSensitivity, classifySensitivity } from "./packages/engine/src/index.ts"; import { PLAN_PARAM_DEFAULTS } from "./packages/schema/src/user.ts"; const node={id:"solo",chapterId:"ch",title:"solo",summary:"",nodeType:"concept",difficulty:3,pageSpan:{docId:"doc",from:1,to:1},minutes:30,weight:{value:10,confidence:0.8,shares:{scope:0,exam:0,homework:0,outline:1}},evidence:[{docId:"doc",page:1,blocks:["b"]}],terms:[]}; const graph=buildEffectiveGraph({schemaVersion:2,courseId:"c",name:"c",license:"MIT",docs:[],chapters:[{id:"ch",title:"ch",order:0}],nodes:[node],edges:[],exams:[],scope:[],homework:[],signalSummary:{examCount:0,hasScope:false,hasHomework:false,overallConfidence:"low"}},{edges:{},addedEdges:[],nodes:{},forcedInclude:[],diagramOverride:{}},{softMode:PLAN_PARAM_DEFAULTS.softMode}); const base={graph,nodeStates:{},done:[],params:PLAN_PARAM_DEFAULTS}; function findBudget(target:number){let lo=24,hi=36; for(let i=0;i<60;i++){const mid=(lo+hi)/2; const r=analyzeSensitivity({...base,budgetRemaining:mid}); if(r.nodes[0].selectedCount>=target) hi=mid; else lo=mid;} return hi;} for(const target of [4,5,35,36]){const budget=findBudget(target); const r=analyzeSensitivity({...base,budgetRemaining:budget}); const e=r.nodes[0]; console.log("target="+target, "budget="+budget, "selectedCount="+e.selectedCount, "frequency="+e.frequency, "state="+e.state, "counts="+JSON.stringify(r.counts), "classify="+classifySensitivity(target,40));}' | tee .tmp/workflow/qa-r1/engine11-ac3-synthetic.log

# AC3：主金标课程 40 次抽样与耗时
pnpm engine11:sensitivity | tee .tmp/workflow/qa-r1/engine11-ac3-gold.log
```

**复现稳定性**：每次必现（同一输入同种子；AC2 耗时随机器波动但 5 次均远低于 500 ms）。

**最小复现数据**：`data/presets/tcpip-routing-2026/graph.json`（AC1/AC3 主金标）；AC2 的 120 节点合成输入内联在上方命令中。

## 五、解决方案

本轮无失败项，无需修复。维持当前实现；若后续调整种子组成、扰动顺序、三态阈值或选择算法，应重跑 AC1–AC3 及主金标分布回归。

## 六、证据附录

### AC1

**执行命令**

```bash
cd H:/ExamGraph && { for i in $(seq 1 10); do pnpm exec tsx -e 'import { readFileSync } from "node:fs"; import { createHash } from "node:crypto"; import { analyzeSensitivity, buildEffectiveGraph } from "./packages/engine/src/index.ts"; import { CourseGraphSchema } from "./packages/schema/src/index.ts"; import { PLAN_PARAM_DEFAULTS } from "./packages/schema/src/user.ts"; const graph=CourseGraphSchema.parse(JSON.parse(readFileSync("data/presets/tcpip-routing-2026/graph.json","utf8"))); const eff=buildEffectiveGraph(graph,{edges:{},addedEdges:[],nodes:{},forcedInclude:[],diagramOverride:{}},{softMode:PLAN_PARAM_DEFAULTS.softMode}); const r=analyzeSensitivity({graph:eff,nodeStates:{},done:[],params:PLAN_PARAM_DEFAULTS,budgetRemaining:180}); console.log("run="+process.argv[1], createHash("sha256").update(JSON.stringify(r)).digest("hex"), "seed="+r.seed, "nodes="+r.nodes.length, "sum="+(r.counts["稳健必学"]+r.counts["边界摇摆"]+r.counts["稳健暂缓"]));' "$i"; done; } | tee .tmp/workflow/qa-r1/engine11-ac1.log; echo "unique_hashes=$(awk '{print $2}' .tmp/workflow/qa-r1/engine11-ac1.log | sort -u | wc -l)"
```

**真实输出**

```text
run=1 0a38f6492c63c818e26de6746121592c8bff89b8efefbd870912ec909e2dcbe1 seed=535343328 nodes=50 sum=50
run=2 0a38f6492c63c818e26de6746121592c8bff89b8efefbd870912ec909e2dcbe1 seed=535343328 nodes=50 sum=50
run=3 0a38f6492c63c818e26de6746121592c8bff89b8efefbd870912ec909e2dcbe1 seed=535343328 nodes=50 sum=50
run=4 0a38f6492c63c818e26de6746121592c8bff89b8efefbd870912ec909e2dcbe1 seed=535343328 nodes=50 sum=50
run=5 0a38f6492c63c818e26de6746121592c8bff89b8efefbd870912ec909e2dcbe1 seed=535343328 nodes=50 sum=50
run=6 0a38f6492c63c818e26de6746121592c8bff89b8efefbd870912ec909e2dcbe1 seed=535343328 nodes=50 sum=50
run=7 0a38f6492c63c818e26de6746121592c8bff89b8efefbd870912ec909e2dcbe1 seed=535343328 nodes=50 sum=50
run=8 0a38f6492c63c818e26de6746121592c8bff89b8efefbd870912ec909e2dcbe1 seed=535343328 nodes=50 sum=50
run=9 0a38f6492c63c818e26de6746121592c8bff89b8efefbd870912ec909e2dcbe1 seed=535343328 nodes=50 sum=50
run=10 0a38f6492c63c818e26de6746121592c8bff89b8efefbd870912ec909e2dcbe1 seed=535343328 nodes=50 sum=50
unique_hashes=1
```

**判定**：PASS。10 次独立进程输出哈希唯一（1），种子、节点数、三态计数和均一致。

### AC2

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx -e 'import { buildEffectiveGraph, analyzeSensitivity } from "./packages/engine/src/index.ts"; import { PLAN_PARAM_DEFAULTS } from "./packages/schema/src/user.ts"; const nodes=Array.from({length:120},(_,i)=>({id:"n"+String(i).padStart(3,"0"),chapterId:"ch",title:"n"+i,summary:"",nodeType:"concept",difficulty:3,pageSpan:{docId:"doc",from:1,to:1},minutes:10+(i%5)*4,weight:{value:1+(i%7),confidence:0.8,shares:{scope:0,exam:0,homework:0,outline:1}},evidence:[{docId:"doc",page:1,blocks:["b"]}],terms:[]})); const edges=Array.from({length:40},(_,i)=>({id:"e"+i,source:"n"+String(i).padStart(3,"0"),target:"n"+String(i+1).padStart(3,"0"),type:"hard",confidence:1,why:"prereq",evidence:[],origin:"rule"})); const graph=buildEffectiveGraph({schemaVersion:2,courseId:"bench",name:"bench",license:"MIT",docs:[],chapters:[{id:"ch",title:"ch",order:0}],nodes,edges,exams:[],scope:[],homework:[],signalSummary:{examCount:0,hasScope:false,hasHomework:false,overallConfidence:"low"}},{edges:{},addedEdges:[],nodes:{},forcedInclude:[],diagramOverride:{}},{softMode:PLAN_PARAM_DEFAULTS.softMode}); const input={graph,nodeStates:{},done:[],params:PLAN_PARAM_DEFAULTS,budgetRemaining:240}; for(let trial=1;trial<=5;trial++){const t0=performance.now(); const r=analyzeSensitivity(input); const ms=performance.now()-t0; console.log("trial="+trial, "elapsedMs="+ms.toFixed(3), "nodes="+r.nodes.length, "selectedTotal="+r.nodes.reduce((s,e)=>s+e.selectedCount,0));}' | tee .tmp/workflow/qa-r1/engine11-ac2.log
```

**真实输出**

```text
trial=1 elapsedMs=163.574 nodes=120 selectedTotal=755
trial=2 elapsedMs=120.656 nodes=120 selectedTotal=755
trial=3 elapsedMs=125.003 nodes=120 selectedTotal=755
trial=4 elapsedMs=120.675 nodes=120 selectedTotal=755
trial=5 elapsedMs=118.647 nodes=120 selectedTotal=755
```

**判定**：PASS。5 次耗时均 < 500 ms（最大 163.574 ms），120 个节点全部出现在结果中。

### AC3

**执行命令（合成输入）**

```bash
cd H:/ExamGraph && pnpm exec tsx -e 'import { buildEffectiveGraph, analyzeSensitivity, classifySensitivity } from "./packages/engine/src/index.ts"; import { PLAN_PARAM_DEFAULTS } from "./packages/schema/src/user.ts"; const node={id:"solo",chapterId:"ch",title:"solo",summary:"",nodeType:"concept",difficulty:3,pageSpan:{docId:"doc",from:1,to:1},minutes:30,weight:{value:10,confidence:0.8,shares:{scope:0,exam:0,homework:0,outline:1}},evidence:[{docId:"doc",page:1,blocks:["b"]}],terms:[]}; const graph=buildEffectiveGraph({schemaVersion:2,courseId:"c",name:"c",license:"MIT",docs:[],chapters:[{id:"ch",title:"ch",order:0}],nodes:[node],edges:[],exams:[],scope:[],homework:[],signalSummary:{examCount:0,hasScope:false,hasHomework:false,overallConfidence:"low"}},{edges:{},addedEdges:[],nodes:{},forcedInclude:[],diagramOverride:{}},{softMode:PLAN_PARAM_DEFAULTS.softMode}); const base={graph,nodeStates:{},done:[],params:PLAN_PARAM_DEFAULTS}; function findBudget(target:number){let lo=24,hi=36; for(let i=0;i<60;i++){const mid=(lo+hi)/2; const r=analyzeSensitivity({...base,budgetRemaining:mid}); if(r.nodes[0].selectedCount>=target) hi=mid; else lo=mid;} return hi;} for(const target of [4,5,35,36]){const budget=findBudget(target); const r=analyzeSensitivity({...base,budgetRemaining:budget}); const e=r.nodes[0]; console.log("target="+target, "budget="+budget, "selectedCount="+e.selectedCount, "frequency="+e.frequency, "state="+e.state, "counts="+JSON.stringify(r.counts), "classify="+classifySensitivity(target,40));}' | tee .tmp/workflow/qa-r1/engine11-ac3-synthetic.log
```

**真实输出（合成输入）**

```text
target=4 budget=24.81810276210308 selectedCount=4 frequency=0.1 state=稳健暂缓 counts={"稳健必学":0,"边界摇摆":0,"稳健暂缓":1} classify=稳健暂缓
target=5 budget=24.919300236739222 selectedCount=5 frequency=0.125 state=边界摇摆 counts={"稳健必学":0,"边界摇摆":1,"稳健暂缓":0} classify=边界摇摆
target=35 budget=34.22663451265544 selectedCount=35 frequency=0.875 state=边界摇摆 counts={"稳健必学":0,"边界摇摆":1,"稳健暂缓":0} classify=边界摇摆
target=36 budget=34.94812160264701 selectedCount=36 frequency=0.9 state=稳健必学 counts={"稳健必学":1,"边界摇摆":0,"稳健暂缓":0} classify=稳健必学
```

**执行命令（主金标）**

```bash
cd H:/ExamGraph && pnpm engine11:sensitivity | tee .tmp/workflow/qa-r1/engine11-ac3-gold.log
```

**真实输出（主金标）**

```text
{
  "courseId": "tcpip-routing-2026",
  "nodes": 50,
  "expectedNodes": 50,
  "iterations": 40,
  "seed": 535343328,
  "budgetMinutes": 180,
  "elapsedMs": 61.552,
  "counts": {
    "稳健必学": 27,
    "边界摇摆": 13,
    "稳健暂缓": 10
  },
  "sum": 50,
  "ok": true,
  "nodesSummary": [
    "n-acl:5/40:边界摇摆",
    "n-admin-distance:1/40:稳健暂缓",
    "n-arp:0/40:稳健暂缓",
    "n-arp-security:0/40:稳健暂缓",
    "n-autonomous-system:37/40:稳健必学",
    "n-bgp:37/40:稳健必学",
    "n-demux:37/40:稳健必学",
    "n-dhcp-relay:6/40:边界摇摆",
    "n-distance-vector:0/40:稳健暂缓",
    "n-dns:6/40:边界摇摆",
    "n-ecmp:5/40:边界摇摆",
    "n-eigrp:40/40:稳健必学",
    "n-encapsulation:40/40:稳健必学",
    "n-gratuitous-arp:0/40:稳健暂缓",
    "n-igmp-mld:18/40:边界摇摆",
    "n-internetwork:40/40:稳健必学",
    "n-ipv4-address:40/40:稳健必学",
    "n-ipv4-header:40/40:稳健必学",
    "n-ipv6-addressing:40/40:稳健必学",
    "n-ipv6-header:40/40:稳健必学",
    "n-ipv6-motivation:40/40:稳健必学",
    "n-ipv6-nd:39/40:稳健必学",
    "n-ipv6-routing:35/40:边界摇摆",
    "n-ipv6-transition:7/40:边界摇摆",
    "n-l2-switch:40/40:稳健必学",
    "n-link-state:40/40:稳健必学",
    "n-mpls:31/40:边界摇摆",
    "n-multicast-basics:38/40:稳健必学",
    "n-multicast-routing:16/40:边界摇摆",
    "n-next-hop:35/40:边界摇摆",
    "n-ospf-neighbor:1/40:稳健暂缓",
    "n-ospf-overview:37/40:稳健必学",
    "n-protocol-port:40/40:稳健必学",
    "n-proxy-arp:0/40:稳健暂缓",
    "n-redistribution:36/40:稳健必学",
    "n-rip:0/40:稳健暂缓",
    "n-route-determine:40/40:稳健必学",
    "n-router:40/40:稳健必学",
    "n-rsvp:0/40:稳健暂缓",
    "n-secondary-address:6/40:边界摇摆",
    "n-six-steps:40/40:稳健必学",
    "n-step1:40/40:稳健必学",
    "n-step2-3:40/40:稳健必学",
    "n-step4-6:38/40:稳健必学",
    "n-subnet-mask:40/40:稳健必学",
    "n-tcpip-stack:40/40:稳健必学",
    "n-topology:40/40:稳健必学",
    "n-unnumbered:1/40:稳健暂缓",
    "n-vlsm:34/40:边界摇摆",
    "n-vrrp:5/40:边界摇摆"
  ]
}
```

**判定**：PASS。实际选中 4/40、5/40、35/40、36/40 分别归为稳健暂缓、边界摇摆、边界摇摆、稳健必学；主金标 `tcpip-routing-2026` 50 个节点三态计数 27 / 13 / 10，和为 50，耗时 61.552 ms。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | PASS | 退出码 0；六阶段（lint / typecheck / test / check:boundaries / check:strict / check:strict --negative）全部成功，完整原文见本节下方；AGENT-03、MEDIA-01 报告引用本节同一基线结果。 |
| 本 feature 的公开契约 | PASS | `git diff --name-only -- packages/schema apps/api` 无输出（schema 与 API 无改动）；`packages/engine/src/index.ts` 导出 `analyzeSensitivity`、`analyzeSensitivityAsync`、`classifySensitivity`、`mulberry32`、`sensitivitySeed` 及结果类型（§六/下方命令输出）；Node/pnpm 下限与依赖未变；`check:boundaries` 0 违规。 |
| 无密钥入库 | PASS | `.env.local` 命中 `.gitignore:11:.env.local`；对全部已修改/新增文件扫描密钥字面量命中 0（下方原文）。本功能无外部凭据调用。 |

**完整 `pnpm verify` 输出**

```bash
cd H:/ExamGraph && pnpm verify > .tmp/workflow/qa-r1/verify.log 2>&1; echo "VERIFY_EXIT=$?"; cat .tmp/workflow/qa-r1/verify.log
```

```text
VERIFY_EXIT=0
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
Scope: 9 of 10 workspace projects
packages/schema typecheck$ tsc --noEmit -p tsconfig.json
packages/schema typecheck: Done
apps/web typecheck$ vue-tsc --noEmit -p tsconfig.json
packages/db typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck: Done
packages/media typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck: Done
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
packages/schema test:    Start at  13:27:08
packages/schema test:    Duration  272ms (import 60%, tests 25%, transform 12%, worker 3%)
packages/schema test: Done
packages/db test$ vitest run
apps/web test$ vitest run
packages/docparse test$ vitest run
packages/engine test$ vitest run
packages/db test:  RUN  v5.1.2 H:/ExamGraph/packages/db
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/packages/engine
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/packages/docparse
apps/web test:  RUN  v5.1.2 H:/ExamGraph/apps/web
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/docparse test:    Start at  13:27:09
packages/docparse test:    Duration  1.14s (tests 47%, import 41%, worker 7%, transform 5%)
packages/docparse test: Done
packages/media test$ vitest run
packages/db test:  Test Files  1 passed | 1 skipped (2)
packages/db test:       Tests  38 passed | 6 skipped (44)
packages/db test:    Start at  13:27:09
packages/db test:    Duration  1.21s (import 95%, worker 3%, transform 1%, tests 1%)
packages/db test: Done
packages/media test:  RUN  v5.1.2 H:/ExamGraph/packages/media
packages/media test:  Test Files  4 passed (4)
packages/media test:       Tests  35 passed (35)
packages/media test:    Start at  13:27:10
packages/media test:    Duration  344ms (import 68%, tests 18%, transform 10%, worker 4%)
packages/media test: Done
apps/web test:  Test Files  5 passed (5)
apps/web test:       Tests  30 passed (30)
apps/web test:    Start at  13:27:09
apps/web test:    Duration  1.80s (environment 87%, import 8%, tests 3%, transform 2%, worker 1%)
apps/web test: Done
packages/engine test:  Test Files  14 passed (14)
packages/engine test:       Tests  207 passed (207)
packages/engine test:    Start at  13:27:09
packages/engine test:    Duration  39.55s (tests 95%, import 4%, worker 1%, transform 1%)
packages/engine test: Done
packages/agent test$ vitest run
packages/eval test$ vitest run
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/packages/eval
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/packages/agent
packages/eval test:  Test Files  6 passed (6)
packages/eval test:       Tests  32 passed (32)
packages/eval test:    Start at  13:27:49
packages/eval test:    Duration  2.87s (tests 80%, import 16%, transform 3%, worker 1%)
packages/eval test: Done
packages/agent test:  Test Files  6 passed (6)
packages/agent test:       Tests  33 passed (33)
packages/agent test:    Start at  13:27:49
packages/agent test:    Duration  3.41s (tests 75%, import 21%, transform 4%, worker 1%)
packages/agent test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/apps/api
apps/api test: {"level":30,"time":1797312473225,"pid":69244,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1797312473229,"pid":69244,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":2.6820000000000164,"msg":"request completed"}
apps/api test:  Test Files  7 passed | 1 skipped (8)
apps/api test:       Tests  44 passed | 7 skipped (51)
apps/api test:    Start at  13:27:52
apps/api test:    Duration  2.39s (tests 65%, import 31%, transform 3%, worker 1%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph


 Test Files  14 passed (14)
      Tests  115 passed (115)
   Start at  13:27:55
   Duration  6.40s (tests 91%, import 7%, transform 1%, worker 1%)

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
.tmp/strict-WH56zX/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-WH56zX/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-WH56zX/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-WH56zX/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
```

**Schema 导出一致性（AGENTS.md §4）**

```bash
cd H:/ExamGraph && pnpm schema:check; echo "SCHEMA_CHECK_EXIT=$?"
```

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
SCHEMA_CHECK_EXIT=0
```

**公开契约与依赖检查**

```bash
cd H:/ExamGraph && { git diff --name-only -- packages/schema apps/api; echo "SCHEMA_AND_API_DIFF_END"; grep -nE "sensitivity|Sensitivity" packages/engine/src/index.ts; } > .tmp/workflow/qa-r1/engine11-contract.log 2>&1; cat .tmp/workflow/qa-r1/engine11-contract.log
```

```text
SCHEMA_AND_API_DIFF_END
87:  analyzeSensitivity,
88:  analyzeSensitivityAsync,
89:  classifySensitivity,
91:  sensitivitySeed,
92:} from './sensitivity.js';
94:  SensitivityAsyncOptions,
95:  SensitivityNodeResult,
96:  SensitivityResult,
97:  SensitivityState,
98:} from './sensitivity.js';
```

**无密钥入库**

```bash
cd H:/ExamGraph && git check-ignore -v .env.local; hits=$( { git diff --name-only; git ls-files --others --exclude-standard; } 2>/dev/null | sort -u | grep -v '^\.env\.local$' | while read f; do if [ -f "$f" ]; then grep -lE '(sk-[A-Za-z0-9]{20,}|Bearer [A-Za-z0-9._-]{20,}|ARK_API_KEY=[A-Za-z0-9._-]{16,}|DASHSCOPE_API_KEY=[A-Za-z0-9._-]{16,})' "$f"; fi; done); if [ -z "$hits" ]; then echo "SECRET_LITERAL_HITS=0"; else echo "$hits"; fi
```

```text
.gitignore:11:.env.local	.env.local
SECRET_LITERAL_HITS=0
```

**基线状态**

```text
 M docs/handoff.md
 M feature_list.json
 M package.json
 M packages/agent/package.json
 M packages/agent/src/index.ts
 M packages/engine/src/index.ts
 M packages/media/src/index.ts
 M pnpm-lock.yaml
 M vitest.shared.ts
?? packages/agent/prompts/
?? packages/agent/src/stages/
?? packages/engine/src/__tests__/sensitivity.test.ts
?? packages/engine/src/sensitivity.ts
?? packages/media/src/tts/
?? scripts/agent03-gold.ts
?? scripts/agent03-pair.test.ts
?? scripts/agent03-pair.ts
?? scripts/engine11-sensitivity.test.ts
?? scripts/engine11-sensitivity.ts
?? scripts/media01-tts.ts
c49f1a2b92b35c9346fdbc0a4ebfb578fee27614
```

## 八、规格疑问（可选）

无阻塞规格疑问。观察：主金标 `data/presets/tcpip-routing-2026/graph.json` 为 50 节点、59 边；本报告按 `runGoldSensitivity` 的 180 分钟预算口径记录分布，三态计数之和等于节点数。

## 九、结论摘要（不超过 5 行）

ENGINE-11 全部 AC PASS：同种子跨 10 进程输出哈希唯一；120 节点 40 次抽样耗时约 119–164 ms（< 500 ms）；合成边界 4/40、5/40、35/40、36/40 三态正确，主金标 50 节点分布 27/13/10 且耗时 61.552 ms。同基线 `pnpm verify` 退出码 0 且 32 个 schema 一致，无阻塞项。
