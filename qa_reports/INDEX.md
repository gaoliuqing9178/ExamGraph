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

## 说明

- DB-01 是第一个走完「子代理独立验收」流程的 feature（`AGENTS.md` §3.5）。
- INFRA-01 / INFRA-02 / SCHEMA-01 的结论来自开发 Agent 自查，按 `AGENTS.md` §3.5「已交付 feature 的补救」需重新独立验收。
- DB-01 round 1 的规格疑问见 `qa_reports/DB-01-round1.md` §八；其中 `Plan.sprint` 已由负责人裁决（保持 `string[]`），
  分区滚动创建、`check:strict --negative` 接入 `verify` 属遗留待排期。
- TRACK-01 round 1 按当时的 4 条 AC 判定（AC1 FAIL / AC2 PASS / AC3 PASS / AC4 FAIL）。round 1 之后负责人裁决
  把原 AC4 拆成 AC4（标注规范完备，机器可判）+ AC5（κ ≥ 0.70，需独立凭据），并新增 `qa_template.md` §3.5
  「需要人工凭据的 AC」的判定口径；**round 2 起按 5 条 AC 判定**。
- TRACK-01 round 2（`qa_reports/TRACK-01-round2.md`）AC1–AC5 全 PASS。验收方在 §八 提出两项需负责人裁决的残余风险，
  裁决结果：**AC5 凭据强度「接受现状」**（声明由负责人本人给出，按 §3.5 口径成立；结构性缺陷「A 的结果在 B 标注前已存在于
  同一工作区」记为遗留）；**§9.4 形态偏离「接受并记入偏差」**（6/8 为 PDF，其中微观/生理为 1904/1897 年英文公有领域专著）。


