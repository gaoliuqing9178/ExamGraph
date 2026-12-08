# QA 验收报告 · SCHEMA-01 · round 1

## 一、进展日期

`2026-12-08` / T1

## 二、验收结果

**PASS**（4/4 AC 全部通过）

## 三、通过/失败原因

### AC 表

| AC | 判定 | 证据 |
|---|---|---|
| AC1 所有 schema 均可在严格模式下 parse 一份合法样本 | PASS | `Tests 72 passed (72)`；registry 遍历保证 31 个 schema 逐个有正向样本，且与样本表一一对应 |
| AC2 非法输入被拒绝且错误信息包含字段路径 | PASS | `Tests 32 passed (32)`；`{ docId: 1 }` → 路径 `docId`；`DiagramSpec` 19 节点 → 路径 `nodes` |
| AC3 JSON Schema 与 Zod 完全一致 | PASS | `全部 31 个 schema 一致`；反向变异测试：改坏 `maxItems` 后校验 FAIL 并点名 `DiagramSpec` |
| AC4 DiagramSpec 的 nodes ≤ 18、edges ≤ 30 被 schema 层直接拒绝 | PASS | 19 节点 / 31 边均抛 `ZodError`；18 节点 / 30 边通过（边界内） |

### 原始输出

**AC1 —— 正向用例**

```
$ pnpm --filter @examgraph/schema test
 RUN  v5.1.2 H:/ExamGraph/packages/schema

 Test Files  2 passed (2)
      Tests  72 passed (72)
   Duration  314ms (import 67%, tests 19%, transform 11%, worker 3%)
```

**AC2 —— 非法输入与错误路径（节选断言）**

```
✓ AC2：Evidence 非法输入 > 传 { docId: 1 } 被拒，错误路径为 docId
✓ AC2：Evidence 非法输入 > page 为 0 被拒（1-based），错误路径为 page
✓ AC2：Evidence 非法输入 > blocks 含空字符串被拒，路径指向具体下标  → blocks.1
✓ AC4：DiagramSpec 节点数与边数上限 > 19 个节点被拒，错误路径为 nodes
✓ AC4：DiagramSpec 节点数与边数上限 > 31 条边被拒，错误路径为 edges
✓ AC4：DiagramSpec 节点数与边数上限 > 18 个节点通过（边界内）
✓ AC4：DiagramSpec 节点数与边数上限 > 30 条边通过（边界内）
```

**AC3 —— JSON Schema 一致性**

```
$ pnpm schema:check
  PASS  QuizItem               一致
  PASS  QuizItemValidated      一致

全部 31 个 schema 一致
```

反向验证（变异测试，确认校验真能发现漂移）：

```
✓ AC3 反向：漂移必须被发现 > 改坏一份 JSON Schema 的约束，校验必须 FAIL 并点名
    → 把 nodes.maxItems 从 18 改成 99，schema:check 退出码非 0，输出含 "DiagramSpec" 与 "不一致"
✓ AC3 反向：漂移必须被发现 > 删除一份 JSON Schema，校验必须 FAIL 并报缺失
```

**AC4 —— 约束保真度（导出的 JSON Schema 不是空壳）**

```
DiagramSpec.json   nodes.maxItems = 18        edges.maxItems = 30
Evidence.json      page.minimum = 1           docId.minLength = 1
CourseGraph.json   schemaVersion.const = 2
PlanParams.json    required 长度 = 13
```

**附加检查**

```
$ pnpm lint                exit=0
$ pnpm typecheck           exit=0
$ pnpm test                exit=0   （9 个 workspace + 根，合计 133 条）
$ pnpm check:boundaries    exit=0   合计：20 个文件，0 处违规
$ pnpm check:strict        exit=0
```

## 四、复现步骤

```bash
cd H:\ExamGraph
pnpm install

# AC1 + AC2 + AC4
pnpm --filter @examgraph/schema test

# AC3（正向）
pnpm schema:check

# AC3（反向：确认校验能发现漂移）
pnpm exec vitest run scripts/export-json-schema.test.ts

# 全量
pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict
```

## 五、解决方案

本轮无需修复。

## 六、关键决策（规格未写死、需确认的选型）

| 编号 | 议题 | 选定 | 理由 / 代价 |
|---|---|---|---|
| D1 | `weight.shares` 四项是否归一化 | **不强制求和**，只限制每项 ∈ [0,1] | 已裁决。允许中间态，归一化由引擎层做（§4.7） |
| D2 | `DiagramNode.label ≤ 18 字` 放哪层 | **不在 schema 层**，交给 §5.10 C1 校验器 | 已裁决。代价：LLM 输出超长 label 时 schema 放行、到 §5.10 才拒，多一次 LLM 往返 |
| D3 | `PlanParams` 13 项是否必填 | **全部必填**，另导出 `PLAN_PARAM_DEFAULTS` 供调用方填充 | 已裁决。与 §3.7 `UserStudyState.params: Partial<PlanParams>` 不冲突（那是覆盖层） |
| D4 | `Evidence.blocks` 是否允许空 | **允许** | 图表降级、讲义降级路径可能只有页级证据；规格未要求至少一块 |
| D5 | `BBox` 是否限制在 0~1 | **不限制** | 解析端算出的 bbox 可能因形状跨页略越界；schema 拒掉会丢合法中间产物，渲染层 clamp |
| D6 | `DocBlock.id` 是否强制格式 | **只要求非空** | 规格的 "L12"/"sp3"/"sp5!r2c1" 是约定而非契约；强制会让未来改 id 规则变成破坏性变更 |
| D7 | 额外导出 `QuizItemValidatedSchema` | 新增 | `QuizItem` 保持规格 §5.11 的原始形状；题型交叉约束（单选需选项、填空需容差、判断答案键）放在独立 schema，不污染基础形状 |
| D8 | `plan.ts` 与 `user.ts` 拆文件 | 新增 `plan.ts` | `user.ts` 是用户侧持久化状态（§3.7），`plan.ts` 是引擎计算产物（§4.1），生命周期不同 |

## 七、规格疑问

### Q1 · AC2 的验收方式需要补充

`feature_list.json` 的 AC2 写「对 Evidence 传 `{ docId: 1 }`，对 DiagramSpec 传 nodes 超过 18 个」，但未说明如何判定「错误路径正确」。本实现用 `ZodError.issues[].path` 断言到具体字段（如 `blocks.1` 而非只断言 `blocks`）。

### Q2 · `PlanParams` 必填与 §3.7 `Partial` 的关系

§3.7 写 `UserStudyState.params: Partial<PlanParams>`，§4.1 未说明 `PlanParams` 本身是否必填。已按「全部必填」实现，`UserStudyState.params` 仍为 partial 覆盖层。如需调整请告知。

### Q3 · `Plan.sprint` 的类型

§4.1 写 `sprint: string[]`，但同节的 `PlanTask` 有完整结构。本实现按规格字面实现为 `string[]`（节点 id 列表），同时导出 `SprintTaskSchema` 备用。若 sprint 应为 `PlanTask[]`，属破坏性变更，需确认。

## 八、证据附录

| 项 | 命令 | 退出码 |
|---|---|---|
| schema 单测 | `pnpm --filter @examgraph/schema test` | 0 |
| 根单测（含 AC3 变异） | `pnpm exec vitest run` | 0 |
| JSON Schema 一致性 | `pnpm schema:check` | 0 |
| lint | `pnpm lint` | 0 |
| typecheck | `pnpm typecheck` | 0 |
| 包边界 | `pnpm check:boundaries` | 0 |
| 严格模式 | `pnpm check:strict` | 0 |

## 九、结论摘要

SCHEMA-01 四条 AC 全部 PASS，31 个 Zod schema 落地并导出 JSON Schema，一致性校验含反向变异测试。规格未写死的 8 处选型已列出，其中 D1/D2/D3 经负责人裁决。需要确认的是 Q3（`Plan.sprint` 类型）——若应为 `PlanTask[]`，属破坏性变更，越早定越好。下一阶段：DB-01。
