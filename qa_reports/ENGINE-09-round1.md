# 验收报告 · ENGINE-09

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | ENGINE-09 |
| feature_title | 确定性判分纯函数：单选/判断字符串全等、数值填空容差比较。绝不调用任何模型。 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-11 / T5**（`feature_list.json` 的 `day: "T5"`；验收执行于 2026-12-11 20:01–20:08） |
| 报告生成时间 | 2026-12-11 20:08 |
| 代码基线 | `H:\ExamGraph` 工作树，HEAD `c89e955` + 待提交变更（`packages/engine/src/{grade,mastery,closure,greedy}.ts`、`packages/engine/src/raw-import.d.ts`、`packages/engine/src/index.ts`、`packages/engine/src/__tests__/{grade,mastery,greedy}.test.ts`、`docs/handoff.md`） |
| 验收方 | qa-engine-09-08-02-round1（独立验收子代理，全新上下文，未参与实现） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 单选、判断、数值填空三种题型各成对（正确/错误共 6 组）经 `@examgraph/engine` 公开导出 `grade` 循环调用 1000 次，每组唯一结果集合大小均为 1，入参未被修改（§六 AC1）。 |
| AC2 | PASS | `normalizeAnswer` 正确处理全角转半角、去空白、大小写与中文括号统一；48/48 条三种题型成对正确/错误变体（含空串、纯空白、非数值、半截数字、全半角、大小写、括号、多选拼接）均判分准确且透传 `explanation`（§六 AC2）。 |
| AC3 | PASS | 二进制精确值 `key=8, tol=0.125` 恰等于容差（`8.125` / `7.875`）判对、再超 `1e-9` 判错；`defaultNumericTolerance(0)=0.01`、`defaultNumericTolerance(-200)=2`；`withDefaultNumericTolerance` 入库补齐后通过 `QuizItemValidatedSchema` 且保持非默认显式容差 `0.25` 优先（§六 AC3）。 |
| AC4 | PASS | 静态核对 `packages/engine/src/grade.ts` 仅含 1 条 `import type`，运行时导入数为 0、禁用网络/IO/时间/随机命中 0；动态劫持 `fetch` / `WebSocket` / `XMLHttpRequest` / `Date.now` / `Math.random` 后运行三种题型，全部入口调用计数为 0（§六 AC4）。 |

## 三、通过 / 失败原因

全部 AC 达成，无 FAIL / BLOCKED。

- **AC1**：`grade` 仅依赖确定性字符串归一化与数值运算，无内部可变状态；6 组测试每组 1000 次调用均返回完全一致的 `{ correct, explanation }`，且入参 `QuizItem` 字节级不变。
- **AC2**：`normalizeAnswer` 将全角 ASCII（`U+FF01..U+FF5E`）转为半角、`U+3000` 与空白移除、中文括号 `【】〔〕` 统一并转小写，但不剥离标点或选项文本；单选、判断（含正反别名与非法词）、数值填空（含科学计数、空串、`NaN`、`Infinity`、十六进制、夹杂单位）48/48 全符预期。
- **AC3**：数值比较按 `Math.abs(value - key) <= tolerance` 执行（含等号）；`defaultNumericTolerance` 严格按 `max(0.01, |key| * 0.01)` 计算；`withDefaultNumericTolerance` 对缺省容差的数值题返回新对象并补齐默认容差（通过 `QuizItemValidatedSchema`），对显式容差原样保留并优先于默认公式。
- **AC4**：`packages/engine/src/grade.ts` 仅存在类型导入 `import type { QuizItem } from '@examgraph/schema'`，0 运行时依赖；劫持全局网络与非纯入口后运行三种题型，所有调用计数均为 0，且 `pnpm check:boundaries` 报告 `packages/engine` 14 个文件 0 处 `node:*` 违规。

## 四、复现步骤

> 环境：Windows 11 / Windows PowerShell 5.1 / Node 22.20.0 / pnpm 11.1.3。以下脚本全文均列于「六、证据附录」，落盘至 `.tmp/qa/` 后可直接复制运行。

```powershell
# 0) 进入工作区并核对基线
cd H:\ExamGraph
git rev-parse --short HEAD              # 期望 c89e955
git status --short

# 1) 构建 @examgraph/engine（黑盒脚本从公开 dist 导出导入）
pnpm --filter @examgraph/engine build

# 2) 按顺序独立执行 AC1–AC4 黑盒验证脚本（脚本全文见 §六）
pnpm exec tsx .tmp/qa/engine09-ac1.ts; Write-Output "EXIT=$LASTEXITCODE"
pnpm exec tsx .tmp/qa/engine09-ac2.ts; Write-Output "EXIT=$LASTEXITCODE"
pnpm exec tsx .tmp/qa/engine09-ac3.ts; Write-Output "EXIT=$LASTEXITCODE"
pnpm exec tsx .tmp/qa/engine09-ac4.ts; Write-Output "EXIT=$LASTEXITCODE"

# 3) 批次附加检查（全量 verify + schema 一致性 + 密钥扫描）
pnpm verify; Write-Output "EXIT_CODE=$LASTEXITCODE"
pnpm schema:check; Write-Output "SCHEMA_EXIT=$LASTEXITCODE"
```

**复现稳定性**：每次必现（纯函数确定性计算，AC1–AC4 各执行退出码均为 0）。

**最小复现数据**：各脚本内通过 `QuizItemSchema` / `QuizItemValidatedSchema` 构造最小题目对象，不依赖外部服务或外部数据目录。

## 五、解决方案

本轮全部 AC 及批次附加检查均为 `PASS`，无需修复代码。

**后续回归复跑清单**（若后续修改 `packages/engine/src/grade.ts` 或 `packages/schema/src/quiz.ts`）
- 涉及文件：`packages/engine/src/grade.ts`、`packages/engine/src/index.ts`、`packages/schema/src/quiz.ts`
- 回归风险：改动归一化规则可能误放过错误变体（AC2）；改动容差公式或比较符号可能破坏等号边界或入库强化校验（AC3）；引入运行时依赖可能破坏纯计算（AC4）或 ADR-3 包边界
- 需复跑的 AC：ENGINE-09 AC1、AC2、AC3、AC4 全量复跑，并重新执行 `pnpm verify` 与 `pnpm schema:check`

## 六、证据附录

### AC1

**执行命令**

```powershell
cd H:\ExamGraph
pnpm --filter @examgraph/engine build
pnpm exec tsx .tmp/qa/engine09-ac1.ts; Write-Output "EXIT=$LASTEXITCODE"
```

**脚本全文 `.tmp/qa/engine09-ac1.ts`**

```ts
import { grade } from '@examgraph/engine';
import type { QuizItem } from '@examgraph/schema';
import { QuizItemValidatedSchema } from '@examgraph/schema';

function makeItem(overrides: Partial<QuizItem>): QuizItem {
  return QuizItemValidatedSchema.parse({
    id: 'qa-q1',
    courseId: 'qa-c1',
    chapterId: 'qa-ch1',
    nodeId: 'qa-n1',
    qtype: 'single_choice',
    stem: '独立验收测试题干',
    options: [
      { key: 'A', text: '甲' },
      { key: 'B', text: '乙' },
      { key: 'C', text: '丙' },
      { key: 'D', text: '丁' },
    ],
    answerKey: 'C',
    explanation: '标准解析',
    evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
    trustTier: 'human_verified',
    usage: 'inline',
    ...overrides,
  });
}

const cases: Array<{ label: string; item: QuizItem; answer: string }> = [
  { label: 'single_choice/正确', item: makeItem({}), answer: 'ｃ' },
  { label: 'single_choice/错误', item: makeItem({}), answer: 'A' },
  {
    label: 'true_false/正确',
    item: makeItem({ id: 'qa-q2', qtype: 'true_false', options: undefined, answerKey: 'true' }),
    answer: '正确',
  },
  {
    label: 'true_false/错误',
    item: makeItem({ id: 'qa-q2b', qtype: 'true_false', options: undefined, answerKey: 'true' }),
    answer: '错',
  },
  {
    label: 'numeric_fill/正确',
    item: makeItem({
      id: 'qa-q3',
      qtype: 'numeric_fill',
      options: undefined,
      answerKey: '8',
      numericTolerance: 0.125,
    }),
    answer: '8.125',
  },
  {
    label: 'numeric_fill/错误',
    item: makeItem({
      id: 'qa-q3b',
      qtype: 'numeric_fill',
      options: undefined,
      answerKey: '8',
      numericTolerance: 0.125,
    }),
    answer: '9',
  },
];

let allOk = true;
for (const c of cases) {
  const before = JSON.stringify(c.item);
  const set = new Set<string>();
  for (let i = 0; i < 1000; i += 1) {
    set.add(JSON.stringify(grade(c.item, c.answer)));
  }
  const mutated = JSON.stringify(c.item) !== before;
  const ok = set.size === 1 && !mutated;
  if (!ok) allOk = false;
  console.log(
    `${c.label}: calls=1000 uniqueResults=${set.size} sample=${[...set][0]} mutated=${mutated} ok=${ok}`,
  );
}
console.log(`ENGINE-09 AC1 SUMMARY: ${allOk ? 'PASS' : 'FAIL'}`);
if (!allOk) process.exit(1);
```

**真实输出**

```text
single_choice/正确: calls=1000 uniqueResults=1 sample={"correct":true,"explanation":"标准解析"} mutated=false ok=true
single_choice/错误: calls=1000 uniqueResults=1 sample={"correct":false,"explanation":"标准解析"} mutated=false ok=true
true_false/正确: calls=1000 uniqueResults=1 sample={"correct":true,"explanation":"标准解析"} mutated=false ok=true
true_false/错误: calls=1000 uniqueResults=1 sample={"correct":false,"explanation":"标准解析"} mutated=false ok=true
numeric_fill/正确: calls=1000 uniqueResults=1 sample={"correct":true,"explanation":"标准解析"} mutated=false ok=true
numeric_fill/错误: calls=1000 uniqueResults=1 sample={"correct":false,"explanation":"标准解析"} mutated=false ok=true
ENGINE-09 AC1 SUMMARY: PASS
EXIT=0
```

**判定**：PASS。三种题型正确与错误样本各循环调用 1000 次，唯一结果集合大小均为 1，入参未变。

---

### AC2

**执行命令**

```powershell
cd H:\ExamGraph
pnpm exec tsx .tmp/qa/engine09-ac2.ts; Write-Output "EXIT=$LASTEXITCODE"
```

**脚本全文 `.tmp/qa/engine09-ac2.ts`**

```ts
import { grade, normalizeAnswer } from '@examgraph/engine';
import type { QuizItem } from '@examgraph/schema';
import { QuizItemValidatedSchema } from '@examgraph/schema';

function makeItem(overrides: Partial<QuizItem>): QuizItem {
  return QuizItemValidatedSchema.parse({
    id: 'qa-ac2',
    courseId: 'qa-c1',
    chapterId: 'qa-ch1',
    nodeId: 'qa-n1',
    qtype: 'single_choice',
    stem: '测试题干',
    options: [
      { key: 'A', text: '选项甲' },
      { key: 'B', text: '选项乙' },
      { key: 'C', text: '选项丙' },
      { key: 'D', text: '选项丁' },
    ],
    answerKey: 'C',
    explanation: 'AC2解析说明',
    evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
    trustTier: 'human_verified',
    usage: 'inline',
    ...overrides,
  });
}

const single = makeItem({});
const tfTrue = makeItem({ id: 'tf-t', qtype: 'true_false', options: undefined, answerKey: 'true' });
const tfFalse = makeItem({
  id: 'tf-f',
  qtype: 'true_false',
  options: undefined,
  answerKey: 'false',
});
const num = makeItem({
  id: 'num-1',
  qtype: 'numeric_fill',
  options: undefined,
  answerKey: '12.5',
  numericTolerance: 0.5,
});

console.log('== normalizeAnswer 直接核对 ==');
const normCases: Array<[string, string]> = [
  ['  Ｃ\u3000', 'c'],
  ['（ＡＢ）', '(ab)'],
  ['【12.5】', '[12.5]'],
  ['〔True〕', '(true)'],
  ['＋１２．５Ｅ０', '+12.5e0'],
];
let allOk = true;
for (const [raw, expected] of normCases) {
  const actual = normalizeAnswer(raw);
  const ok = actual === expected;
  if (!ok) allOk = false;
  console.log(`normalize(${JSON.stringify(raw)}) => ${JSON.stringify(actual)} expected=${JSON.stringify(expected)} ok=${ok}`);
}

console.log('== 三种题型成对正确/错误变体核对 ==');
const cases: Array<[string, QuizItem, string, boolean]> = [
  ['single/原样C', single, 'C', true],
  ['single/小写c', single, 'c', true],
  ['single/全角Ｃ', single, 'Ｃ', true],
  ['single/全角小写ｃ', single, 'ｃ', true],
  ['single/空白+全角空格', single, ' \t\u3000C\n ', true],
  ['single/错选A', single, 'A', false],
  ['single/错选全角ａ', single, 'ａ', false],
  ['single/空串', single, '', false],
  ['single/纯空白', single, '  \u3000\t ', false],
  ['single/多选拼接CD', single, 'CD', false],
  ['single/带括号(C)', single, '（C）', false],
  ['single/中文方括号【C】', single, '【C】', false],
  ['single/选项文本', single, '选项丙', false],
  ['tf(true)/原样true', tfTrue, 'true', true],
  ['tf(true)/大写TRUE', tfTrue, 'TRUE', true],
  ['tf(true)/全角ｔｒｕｅ', tfTrue, 'ｔｒｕｅ', true],
  ['tf(true)/全角大写Ｔ', tfTrue, 'Ｔ', true],
  ['tf(true)/中文对', tfTrue, '对', true],
  ['tf(true)/中文正确', tfTrue, '正确', true],
  ['tf(true)/符号√', tfTrue, '√', true],
  ['tf(true)/false判错', tfTrue, 'false', false],
  ['tf(true)/错判错', tfTrue, '错', false],
  ['tf(true)/空串', tfTrue, '', false],
  ['tf(true)/非布尔词yes', tfTrue, 'yes', false],
  ['tf(true)/数字1', tfTrue, '1', false],
  ['tf(false)/混合大小写False', tfFalse, 'False', true],
  ['tf(false)/全角Ｆ', tfFalse, 'Ｆ', true],
  ['tf(false)/中文错', tfFalse, '错', true],
  ['tf(false)/符号×', tfFalse, '×', true],
  ['tf(false)/符号x', tfFalse, 'Ｘ', true],
  ['tf(false)/true判错', tfFalse, 'true', false],
  ['tf(false)/对判错', tfFalse, '对', false],
  ['tf(false)/空串', tfFalse, '', false],
  ['numeric/精确12.5', num, '12.5', true],
  ['numeric/全角１２．５', num, '１２．５', true],
  ['numeric/全角正号＋１２．５', num, '＋１２．５', true],
  ['numeric/前后空白', num, ' \u300012.5\n', true],
  ['numeric/科学计数1.25E1', num, '1.25E1', true],
  ['numeric/容差内12.0', num, '12.0', true],
  ['numeric/容差外13.1', num, '13.1', false],
  ['numeric/符号相反-12.5', num, '-12.5', false],
  ['numeric/空串', num, '', false],
  ['numeric/非数值abc', num, 'abc', false],
  ['numeric/数字夹杂单位12.5m', num, '12.5m', false],
  ['numeric/NaN', num, 'NaN', false],
  ['numeric/Infinity', num, 'Infinity', false],
  ['numeric/十六进制0xc', num, '0xc', false],
  ['numeric/带中文括号（12.5）', num, '（12.5）', false],
];

let passed = 0;
for (const [label, item, answer, expected] of cases) {
  const res = grade(item, answer);
  const ok = res.correct === expected && res.explanation === item.explanation;
  if (ok) passed += 1;
  else allOk = false;
  console.log(
    `${label}: answer=${JSON.stringify(answer)} expected=${expected} actual=${res.correct} explMatch=${res.explanation === item.explanation} ok=${ok}`,
  );
}
console.log(`ENGINE-09 AC2 SUMMARY: ${passed}/${cases.length} passed -> ${allOk ? 'PASS' : 'FAIL'}`);
if (!allOk) process.exit(1);
```

**真实输出**

```text
== normalizeAnswer 直接核对 ==
normalize("  Ｃ　") => "c" expected="c" ok=true
normalize("（ＡＢ）") => "(ab)" expected="(ab)" ok=true
normalize("【12.5】") => "[12.5]" expected="[12.5]" ok=true
normalize("〔True〕") => "(true)" expected="(true)" ok=true
normalize("＋１２．５Ｅ０") => "+12.5e0" expected="+12.5e0" ok=true
== 三种题型成对正确/错误变体核对 ==
single/原样C: answer="C" expected=true actual=true explMatch=true ok=true
single/小写c: answer="c" expected=true actual=true explMatch=true ok=true
single/全角Ｃ: answer="Ｃ" expected=true actual=true explMatch=true ok=true
single/全角小写ｃ: answer="ｃ" expected=true actual=true explMatch=true ok=true
single/空白+全角空格: answer=" \t　C\n " expected=true actual=true explMatch=true ok=true
single/错选A: answer="A" expected=false actual=false explMatch=true ok=true
single/错选全角ａ: answer="ａ" expected=false actual=false explMatch=true ok=true
single/空串: answer="" expected=false actual=false explMatch=true ok=true
single/纯空白: answer="  　\t " expected=false actual=false explMatch=true ok=true
single/多选拼接CD: answer="CD" expected=false actual=false explMatch=true ok=true
single/带括号(C): answer="（C）" expected=false actual=false explMatch=true ok=true
single/中文方括号【C】: answer="【C】" expected=false actual=false explMatch=true ok=true
single/选项文本: answer="选项丙" expected=false actual=false explMatch=true ok=true
tf(true)/原样true: answer="true" expected=true actual=true explMatch=true ok=true
tf(true)/大写TRUE: answer="TRUE" expected=true actual=true explMatch=true ok=true
tf(true)/全角ｔｒｕｅ: answer="ｔｒｕｅ" expected=true actual=true explMatch=true ok=true
tf(true)/全角大写Ｔ: answer="Ｔ" expected=true actual=true explMatch=true ok=true
tf(true)/中文对: answer="对" expected=true actual=true explMatch=true ok=true
tf(true)/中文正确: answer="正确" expected=true actual=true explMatch=true ok=true
tf(true)/符号√: answer="√" expected=true actual=true explMatch=true ok=true
tf(true)/false判错: answer="false" expected=false actual=false explMatch=true ok=true
tf(true)/错判错: answer="错" expected=false actual=false explMatch=true ok=true
tf(true)/空串: answer="" expected=false actual=false explMatch=true ok=true
tf(true)/非布尔词yes: answer="yes" expected=false actual=false explMatch=true ok=true
tf(true)/数字1: answer="1" expected=false actual=false explMatch=true ok=true
tf(false)/混合大小写False: answer="False" expected=true actual=true explMatch=true ok=true
tf(false)/全角Ｆ: answer="Ｆ" expected=true actual=true explMatch=true ok=true
tf(false)/中文错: answer="错" expected=true actual=true explMatch=true ok=true
tf(false)/符号×: answer="×" expected=true actual=true explMatch=true ok=true
tf(false)/符号x: answer="Ｘ" expected=true actual=true explMatch=true ok=true
tf(false)/true判错: answer="true" expected=false actual=false explMatch=true ok=true
tf(false)/对判错: answer="对" expected=false actual=false explMatch=true ok=true
tf(false)/空串: answer="" expected=false actual=false explMatch=true ok=true
numeric/精确12.5: answer="12.5" expected=true actual=true explMatch=true ok=true
numeric/全角１２．５: answer="１２．５" expected=true actual=true explMatch=true ok=true
numeric/全角正号＋１２．５: answer="＋１２．５" expected=true actual=true explMatch=true ok=true
numeric/前后空白: answer=" 　12.5\n" expected=true actual=true explMatch=true ok=true
numeric/科学计数1.25E1: answer="1.25E1" expected=true actual=true explMatch=true ok=true
numeric/容差内12.0: answer="12.0" expected=true actual=true explMatch=true ok=true
numeric/容差外13.1: answer="13.1" expected=false actual=false explMatch=true ok=true
numeric/符号相反-12.5: answer="-12.5" expected=false actual=false explMatch=true ok=true
numeric/空串: answer="" expected=false actual=false explMatch=true ok=true
numeric/非数值abc: answer="abc" expected=false actual=false explMatch=true ok=true
numeric/数字夹杂单位12.5m: answer="12.5m" expected=false actual=false explMatch=true ok=true
numeric/NaN: answer="NaN" expected=false actual=false explMatch=true ok=true
numeric/Infinity: answer="Infinity" expected=false actual=false explMatch=true ok=true
numeric/十六进制0xc: answer="0xc" expected=false actual=false explMatch=true ok=true
numeric/带中文括号（12.5）: answer="（12.5）" expected=false actual=false explMatch=true ok=true
ENGINE-09 AC2 SUMMARY: 48/48 passed -> PASS
EXIT=0
```

**判定**：PASS。规范化仅消除书写差异，所有 48 条正反变体逐项匹配预期。

---

### AC3

**执行命令**

```powershell
cd H:\ExamGraph
pnpm exec tsx .tmp/qa/engine09-ac3.ts; Write-Output "EXIT=$LASTEXITCODE"
```

**脚本全文 `.tmp/qa/engine09-ac3.ts`**

```ts
import {
  defaultNumericTolerance,
  grade,
  withDefaultNumericTolerance,
} from '@examgraph/engine';
import type { QuizItem } from '@examgraph/schema';
import { QuizItemSchema, QuizItemValidatedSchema } from '@examgraph/schema';

function makeNumeric(answerKey: string, numericTolerance?: number): QuizItem {
  const raw = {
    id: `num-${answerKey}-${String(numericTolerance ?? 'default')}`,
    courseId: 'qa-c1',
    chapterId: 'qa-ch1',
    nodeId: 'qa-n1',
    qtype: 'numeric_fill' as const,
    stem: `标准答案=${answerKey}`,
    answerKey,
    ...(numericTolerance !== undefined ? { numericTolerance } : {}),
    explanation: '数值题解析',
    evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
    trustTier: 'template_generated' as const,
    usage: 'inline' as const,
  };
  return QuizItemSchema.parse(raw);
}

let allOk = true;
const check = (label: string, actual: unknown, expected: unknown) => {
  const ok = actual === expected;
  if (!ok) allOk = false;
  console.log(`${label}: actual=${JSON.stringify(actual)} expected=${JSON.stringify(expected)} ok=${ok}`);
};

console.log('== 1. 二进制精确边界：key=8, tol=0.125 ==');
const exactItem = makeNumeric('8', 0.125);
check('8 + 0.125 (等于上界)', grade(exactItem, '8.125').correct, true);
check('8 - 0.125 (等于下界)', grade(exactItem, '7.875').correct, true);
check('8.125 + 1e-9 (超上界 1e-9)', grade(exactItem, String(8.125 + 1e-9)).correct, false);
check('7.875 - 1e-9 (超下界 1e-9)', grade(exactItem, String(7.875 - 1e-9)).correct, false);

console.log('== 2. 默认容差公式与入库补齐（key=0, key=-200） ==');
check('defaultNumericTolerance(0)', defaultNumericTolerance(0), 0.01);
check('defaultNumericTolerance(-200)', defaultNumericTolerance(-200), 2);
check('defaultNumericTolerance(0.5)', defaultNumericTolerance(0.5), 0.01);
check('defaultNumericTolerance(500)', defaultNumericTolerance(500), 5);

const rawZero = makeNumeric('0');
const rawNeg = makeNumeric('-200');
const rawExplicit = makeNumeric('-200', 0.25);
const snapZero = JSON.stringify(rawZero);

const filledZero = withDefaultNumericTolerance(rawZero);
const filledNeg = withDefaultNumericTolerance(rawNeg);
const keptExplicit = withDefaultNumericTolerance(rawExplicit);

check('入参 rawZero 未被修改', JSON.stringify(rawZero), snapZero);
check('入库前 rawZero 未通过 QuizItemValidatedSchema', QuizItemValidatedSchema.safeParse(rawZero).success, false);
check('补齐后 filledZero.numericTolerance', filledZero.numericTolerance, 0.01);
check('补齐后 filledZero 通过 QuizItemValidatedSchema', QuizItemValidatedSchema.safeParse(filledZero).success, true);
check('补齐后 filledNeg.numericTolerance', filledNeg.numericTolerance, 2);
check('补齐后 filledNeg 通过 QuizItemValidatedSchema', QuizItemValidatedSchema.safeParse(filledNeg).success, true);
check('显式容差 keptExplicit.numericTolerance 保持', keptExplicit.numericTolerance, 0.25);
check('显式容差 keptExplicit 通过 QuizItemValidatedSchema', QuizItemValidatedSchema.safeParse(keptExplicit).success, true);

console.log('== 3. 标准答案 0 / -200 默认容差边界与显式容差覆盖 ==');
check('key=0 默认 tol: +0.01', grade(rawZero, '0.01').correct, true);
check('key=0 默认 tol: -0.01', grade(rawZero, '-0.01').correct, true);
check('key=0 默认 tol: 0.01+1e-9', grade(rawZero, String(0.01 + 1e-9)).correct, false);
check('key=0 默认 tol: -0.01-1e-9', grade(rawZero, String(-0.01 - 1e-9)).correct, false);

check('key=-200 默认 tol: -198', grade(rawNeg, '-198').correct, true);
check('key=-200 默认 tol: -202', grade(rawNeg, '-202').correct, true);
check('key=-200 默认 tol: -198+1e-9', grade(rawNeg, String(-198 + 1e-9)).correct, false);
check('key=-200 默认 tol: -202-1e-9', grade(rawNeg, String(-202 - 1e-9)).correct, false);

check('key=-200 显式 tol=0.25: -199.75 (边界内)', grade(rawExplicit, '-199.75').correct, true);
check('key=-200 显式 tol=0.25: -200.25 (边界内)', grade(rawExplicit, '-200.25').correct, true);
check('key=-200 显式 tol=0.25: -199.75+1e-9 (超显式容差)', grade(rawExplicit, String(-199.75 + 1e-9)).correct, false);
check('key=-200 显式 tol=0.25: -199 (在默认2内但超显式0.25)', grade(rawExplicit, '-199').correct, false);

console.log(`ENGINE-09 AC3 SUMMARY: ${allOk ? 'PASS' : 'FAIL'}`);
if (!allOk) process.exit(1);
```

**真实输出**

```text
== 1. 二进制精确边界：key=8, tol=0.125 ==
8 + 0.125 (等于上界): actual=true expected=true ok=true
8 - 0.125 (等于下界): actual=true expected=true ok=true
8.125 + 1e-9 (超上界 1e-9): actual=false expected=false ok=true
7.875 - 1e-9 (超下界 1e-9): actual=false expected=false ok=true
== 2. 默认容差公式与入库补齐（key=0, key=-200） ==
defaultNumericTolerance(0): actual=0.01 expected=0.01 ok=true
defaultNumericTolerance(-200): actual=2 expected=2 ok=true
defaultNumericTolerance(0.5): actual=0.01 expected=0.01 ok=true
defaultNumericTolerance(500): actual=5 expected=5 ok=true
入参 rawZero 未被修改: actual="{\"id\":\"num-0-default\",\"courseId\":\"qa-c1\",\"chapterId\":\"qa-ch1\",\"nodeId\":\"qa-n1\",\"qtype\":\"numeric_fill\",\"stem\":\"标准答案=0\",\"answerKey\":\"0\",\"explanation\":\"数值题解析\",\"evidence\":[{\"docId\":\"d1\",\"page\":1,\"blocks\":[\"b1\"]}],\"trustTier\":\"template_generated\",\"usage\":\"inline\"}" expected="{\"id\":\"num-0-default\",\"courseId\":\"qa-c1\",\"chapterId\":\"qa-ch1\",\"nodeId\":\"qa-n1\",\"qtype\":\"numeric_fill\",\"stem\":\"标准答案=0\",\"answerKey\":\"0\",\"explanation\":\"数值题解析\",\"evidence\":[{\"docId\":\"d1\",\"page\":1,\"blocks\":[\"b1\"]}],\"trustTier\":\"template_generated\",\"usage\":\"inline\"}" ok=true
入库前 rawZero 未通过 QuizItemValidatedSchema: actual=false expected=false ok=true
补齐后 filledZero.numericTolerance: actual=0.01 expected=0.01 ok=true
补齐后 filledZero 通过 QuizItemValidatedSchema: actual=true expected=true ok=true
补齐后 filledNeg.numericTolerance: actual=2 expected=2 ok=true
补齐后 filledNeg 通过 QuizItemValidatedSchema: actual=true expected=true ok=true
显式容差 keptExplicit.numericTolerance 保持: actual=0.25 expected=0.25 ok=true
显式容差 keptExplicit 通过 QuizItemValidatedSchema: actual=true expected=true ok=true
== 3. 标准答案 0 / -200 默认容差边界与显式容差覆盖 ==
key=0 默认 tol: +0.01: actual=true expected=true ok=true
key=0 默认 tol: -0.01: actual=true expected=true ok=true
key=0 默认 tol: 0.01+1e-9: actual=false expected=false ok=true
key=0 默认 tol: -0.01-1e-9: actual=false expected=false ok=true
key=-200 默认 tol: -198: actual=true expected=true ok=true
key=-200 默认 tol: -202: actual=true expected=true ok=true
key=-200 默认 tol: -198+1e-9: actual=false expected=false ok=true
key=-200 默认 tol: -202-1e-9: actual=false expected=false ok=true
key=-200 显式 tol=0.25: -199.75 (边界内): actual=true expected=true ok=true
key=-200 显式 tol=0.25: -200.25 (边界内): actual=true expected=true ok=true
key=-200 显式 tol=0.25: -199.75+1e-9 (超显式容差): actual=false expected=false ok=true
key=-200 显式 tol=0.25: -199 (在默认2内但超显式0.25): actual=false expected=false ok=true
ENGINE-09 AC3 SUMMARY: PASS
EXIT=0
```

**判定**：PASS。等号边界、超 `1e-9`、标准答案 `0` 与 `-200` 默认容差、入库补齐兼容强化校验、显式容差优先全部达标。

---

### AC4

**执行命令**

```powershell
cd H:\ExamGraph
pnpm exec tsx .tmp/qa/engine09-ac4.ts; Write-Output "EXIT=$LASTEXITCODE"
```

**脚本全文 `.tmp/qa/engine09-ac4.ts`**

```ts
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { grade, withDefaultNumericTolerance } from '@examgraph/engine';
import type { QuizItem } from '@examgraph/schema';

const gradePath = resolve('packages/engine/src/grade.ts');
const src = readFileSync(gradePath, 'utf8');
const importLines = src
  .split(/\r?\n/u)
  .map((line, i) => ({ line: line.trim(), num: i + 1 }))
  .filter(({ line }) => /^import\b/u.test(line));
const runtimeImports = importLines.filter(({ line }) => !/^import\s+type\b/u.test(line));
const forbiddenPattern =
  /\b(fetch|XMLHttpRequest|WebSocket|require|eval|Function|Date|performance|Math\.random|process)\b|import\s*\(|node:/gu;
const forbiddenHits = [...src.matchAll(forbiddenPattern)].map((m) => m[0]);

console.log('== 静态依赖核对 (packages/engine/src/grade.ts) ==');
console.log('全部 import 行:', JSON.stringify(importLines));
console.log('运行时 import 数:', runtimeImports.length);
console.log('禁用网络/IO/时间/随机/动态导入命中:', JSON.stringify(forbiddenHits));

const g = globalThis as Record<string, unknown>;
const origFetch = g.fetch;
const origWS = g.WebSocket;
const origXHR = g.XMLHttpRequest;
const origDateNow = Date.now;
const origMathRandom = Math.random;

const counts = { fetch: 0, WebSocket: 0, XMLHttpRequest: 0, DateNow: 0, MathRandom: 0 };

g.fetch = () => {
  counts.fetch += 1;
  throw new Error('网络调用被拦截: fetch');
};
g.WebSocket = class FakeWS {
  constructor() {
    counts.WebSocket += 1;
    throw new Error('网络调用被拦截: WebSocket');
  }
};
g.XMLHttpRequest = class FakeXHR {
  constructor() {
    counts.XMLHttpRequest += 1;
    throw new Error('网络调用被拦截: XMLHttpRequest');
  }
};
Date.now = () => {
  counts.DateNow += 1;
  return origDateNow();
};
Math.random = () => {
  counts.MathRandom += 1;
  return origMathRandom();
};

const base = {
  courseId: 'c1',
  chapterId: 'ch1',
  nodeId: 'n1',
  stem: '题干',
  explanation: '解析',
  evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
  trustTier: 'human_verified' as const,
  usage: 'inline' as const,
};

const single: QuizItem = {
  ...base,
  id: 's1',
  qtype: 'single_choice',
  options: [
    { key: 'A', text: '甲' },
    { key: 'B', text: '乙' },
  ],
  answerKey: 'A',
};
const tf: QuizItem = { ...base, id: 't1', qtype: 'true_false', answerKey: 'true' };
const num: QuizItem = { ...base, id: 'n1', qtype: 'numeric_fill', answerKey: '-200' };

let r1: unknown;
let r2: unknown;
let r3: unknown;
try {
  r1 = grade(single, 'Ａ');
  r2 = grade(tf, '对');
  r3 = grade(withDefaultNumericTolerance(num), '-198');
} finally {
  g.fetch = origFetch;
  g.WebSocket = origWS;
  g.XMLHttpRequest = origXHR;
  Date.now = origDateNow;
  Math.random = origMathRandom;
}

console.log('== 运行三种题型结果 ==');
console.log('single_choice:', JSON.stringify(r1));
console.log('true_false:', JSON.stringify(r2));
console.log('numeric_fill:', JSON.stringify(r3));
console.log('== 网络与非纯入口调用计数 ==');
console.log(JSON.stringify(counts));

const ok =
  runtimeImports.length === 0 &&
  forbiddenHits.length === 0 &&
  counts.fetch === 0 &&
  counts.WebSocket === 0 &&
  counts.XMLHttpRequest === 0 &&
  counts.DateNow === 0 &&
  counts.MathRandom === 0;
console.log(`ENGINE-09 AC4 SUMMARY: ${ok ? 'PASS' : 'FAIL'}`);
if (!ok) process.exit(1);
```

**真实输出**

```text
== 静态依赖核对 (packages/engine/src/grade.ts) ==
全部 import 行: [{"line":"import type { QuizItem } from '@examgraph/schema';","num":11}]
运行时 import 数: 0
禁用网络/IO/时间/随机/动态导入命中: []
== 运行三种题型结果 ==
single_choice: {"correct":true,"explanation":"解析"}
true_false: {"correct":true,"explanation":"解析"}
numeric_fill: {"correct":true,"explanation":"解析"}
== 网络与非纯入口调用计数 ==
{"fetch":0,"WebSocket":0,"XMLHttpRequest":0,"DateNow":0,"MathRandom":0}
ENGINE-09 AC4 SUMMARY: PASS
EXIT=0
```

**判定**：PASS。无模型/运行时依赖，网络及非纯入口调用计数全为 0。

---

## 七、批次附加检查

本小节归档共同基线（HEAD `c89e955` + 本批待提交变更）的完整全量检查原文，供同批 `ENGINE-08-round1.md` 与 `ENGINE-02-round1.md` 引用。

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | PASS | 退出码 `0`（见下方完整原文）：`eslint .` 0 错；9 个工作区 + 根 `typecheck` 全过；全量单测全过（含 `packages/engine` 6 文件 119 tests）；`check:boundaries` 55 文件 0 违规（`packages/engine` 14 文件 0 违规）；`check:strict` 正例与 4 项反例探针全过。 |
| `pnpm --filter @examgraph/engine build` & `pnpm schema:check` | PASS | `tsup` 构建 `dist\index.js`（25.90 KB）与 `dist\index.d.ts`（11.66 KB），`BUILD_EXIT=0`；全部 32 个 JSON Schema 一致，`SCHEMA_EXIT=0`；`git diff HEAD -- packages/schema` 为空。 |
| 本 feature 的公开契约 | PASS | `packages/engine/src/grade.ts` 交付对应 `artifacts`；`packages/engine/src/index.ts` 导出 `defaultNumericTolerance`、`grade`、`normalizeAnswer`、`withDefaultNumericTolerance`、`GradeResult`；原 ENGINE-01 导出无破坏性改动；`packages/schema` 零改动。 |
| 无密钥入库 & 纯函数核查 | PASS | 扫描本批 10 个新增/改动文件：`SCANNED_FILES=10`、`SECRET_HITS=0`；扫描 `grade.ts`/`mastery.ts`/`closure.ts`/`greedy.ts` 禁用非纯/IO API：`IMPURE_HITS=0`。 |

**`pnpm verify` 完整原始输出**

```powershell
cd H:\ExamGraph
git rev-parse --short HEAD; pnpm verify; Write-Output "EXIT_CODE=$LASTEXITCODE"
```

```text
c89e955
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
Scope: 9 of 10 workspace projects
packages/schema typecheck$ tsc --noEmit -p tsconfig.json
packages/schema typecheck: Done
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
apps/web typecheck$ vue-tsc --noEmit -p tsconfig.json
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
packages/db typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck: Done
packages/media typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck: Done
apps/web typecheck: Done
packages/db typecheck: Done
packages/media typecheck: Done
packages/agent typecheck$ tsc --noEmit -p tsconfig.json
packages/eval typecheck$ tsc --noEmit -p tsconfig.json
packages/agent typecheck: Done
packages/eval typecheck: Done
apps/api typecheck$ tsc --noEmit -p tsconfig.json
apps/api typecheck: Done
$ pnpm -r test && vitest run
Scope: 9 of 10 workspace projects
packages/schema test$ vitest run
packages/schema test:  RUN  v5.1.2 H:/ExamGraph/packages/schema
packages/schema test:  ✓ src/__tests__/negative.test.ts (39 tests) 29ms
packages/schema test:  ✓ src/__tests__/positive.test.ts (42 tests) 39ms
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  81 passed (81)
packages/schema test:    Start at  20:03:03
packages/schema test:    Duration  317ms (import 66%, tests 21%, transform 10%, worker 3%)
packages/schema test: Done
packages/db test$ vitest run
apps/web test$ vitest run
packages/engine test$ vitest run
packages/docparse test$ vitest run
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/packages/engine
packages/db test:  RUN  v5.1.2 H:/ExamGraph/packages/db
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/packages/docparse
apps/web test:  RUN  v5.1.2 H:/ExamGraph/apps/web
packages/engine test:  ✓ src/__tests__/mastery.test.ts (16 tests) 24ms
packages/docparse test:  ✓ src/__tests__/pdf-title-inference.test.ts (2 tests) 6ms
packages/docparse test:  ✓ src/__tests__/image.test.ts (2 tests) 5ms
packages/engine test:  ✓ src/index.test.ts (1 test) 4ms
packages/engine test:  ✓ src/__tests__/cycle.test.ts (9 tests) 20ms
packages/docparse test:  ✓ src/__tests__/pdf.test.ts (11 tests) 16ms
packages/docparse test:  ✓ src/__tests__/mismatch.test.ts (7 tests) 6ms
packages/docparse test:  ✓ src/index.test.ts (1 test) 3ms
packages/engine test:  ✓ src/__tests__/grade.test.ts (46 tests) 25ms
packages/engine test:  ✓ src/__tests__/effective-graph.test.ts (23 tests) 42ms
packages/docparse test:  ✓ src/testing/pptx-builder.test.ts (33 tests) 209ms
packages/docparse test:  ✓ src/__tests__/pptx-normalize.test.ts (7 tests) 105ms
packages/docparse test:  ✓ src/__tests__/pptx-order.test.ts (17 tests) 135ms
packages/docparse test:  ✓ src/__tests__/pptx-reading-order.test.ts (13 tests) 160ms
packages/docparse test:  ✓ src/__tests__/pptx-shapes.test.ts (24 tests) 206ms
packages/docparse test:  Test Files  10 passed (10)
packages/docparse test:       Tests  117 passed (117)
packages/docparse test:    Start at  20:03:03
packages/docparse test:    Duration  665ms (tests 47%, import 40%, worker 7%, transform 6%)
packages/docparse test: Done
packages/media test$ vitest run
packages/db test:  ✓ src/__tests__/schema-contract.test.ts (38 tests) 9ms
packages/engine test:  ✓ src/__tests__/greedy.test.ts (24 tests) 361ms
packages/engine test:  Test Files  6 passed (6)
packages/engine test:       Tests  119 passed (119)
packages/engine test:    Start at  20:03:03
packages/engine test:    Duration  840ms (import 48%, tests 39%, transform 7%, worker 6%)
packages/engine test: Done
packages/media test:  RUN  v5.1.2 H:/ExamGraph/packages/media
packages/media test:  ✓ src/index.test.ts (1 test) 3ms
packages/media test:  Test Files  1 passed (1)
packages/media test:       Tests  1 passed (1)
packages/media test:    Start at  20:03:04
packages/media test:    Duration  172ms (import 50%, transform 24%, worker 17%, tests 9%, environment 1%)
packages/media test: Done
apps/web test:  ✓ src/views/HomeView.test.ts (1 test) 16ms
apps/web test:  Test Files  1 passed (1)
apps/web test:       Tests  1 passed (1)
apps/web test:    Start at  20:03:04
apps/web test:    Duration  1.37s (environment 79%, import 17%, transform 2%, tests 1%)
apps/web test: Done
packages/db test: stdout | src/__tests__/migration.test.ts > 迁移到最终结构（集成，需 Postgres） > AC3 · 并发回填闰月时保留原事件，月界之后的行仍在 DEFAULT
packages/db test: learning_events_2028_02 已挂接，从 DEFAULT 迁回 2 行
packages/db test: stdout | src/__tests__/migration.test.ts > 迁移到最终结构（集成，需 Postgres） > AC3 · 并发回填闰月时保留原事件，月界之后的行仍在 DEFAULT
packages/db test: 月份分区已就绪
packages/db test:  ✓ src/__tests__/migration.test.ts (6 tests) 1568ms
packages/db test:  Test Files  2 passed (2)
packages/db test:       Tests  44 passed (44)
packages/db test:    Start at  20:03:03
packages/db test:    Duration  2.43s (tests 60%, import 38%, worker 1%, transform 1%)
packages/db test: Done
packages/agent test$ vitest run
packages/eval test$ vitest run
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/packages/agent
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/packages/eval
packages/agent test:  ✓ src/index.test.ts (1 test) 2ms
packages/eval test:  ✓ src/index.test.ts (1 test) 3ms
packages/eval test:  Test Files  1 passed (1)
packages/agent test:  Test Files  1 passed (1)
packages/eval test:       Tests  1 passed (1)
packages/eval test:    Start at  20:03:06
packages/agent test:       Tests  1 passed (1)
packages/agent test:    Start at  20:03:06
packages/eval test:    Duration  185ms (import 48%, transform 22%, worker 19%, tests 10%, environment 1%)
packages/agent test:    Duration  186ms (import 49%, transform 24%, worker 19%, tests 8%, environment 1%)
packages/agent test: Done
packages/agent test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/apps/api
apps/api test:  ✓ src/adapters/pdfjs.test.ts (2 tests) 5ms
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 real PDF first pages > recognizes the manually labeled first-page title in linear-algebra/notes.pdf
apps/api test: Warning: TT: undefined function: 3
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 real PDF first pages > recognizes the manually labeled first-page title in linear-algebra/notes.pdf
apps/api test: Warning: TT: undefined function: 3
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 real PDF first pages > recognizes the manually labeled first-page title in linear-algebra/notes.pdf
apps/api test: Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 real PDF first pages > recognizes the manually labeled first-page title in linear-algebra/notes.pdf
apps/api test: Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 real PDF first pages > recognizes the manually labeled first-page title in linear-algebra/notes.pdf
apps/api test: source=linear-algebra/notes.pdf page=1 expected=[{"id":"L3","text":"第一章：行列式"}] actual=[{"id":"L3","text":"第一章：行列式"}]
apps/api test: {"level":30,"time":1796990587718,"pid":86212,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test:  ✓ src/db.test.ts (2 tests) 5ms
apps/api test: {"level":30,"time":1796990587721,"pid":86212,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":2.521199999999908,"msg":"request completed"}
apps/api test:  ✓ src/server.test.ts (2 tests) 174ms
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 real PDF first pages > recognizes the manually labeled first-page title in jurisprudence/philosophy-of-law.pdf
apps/api test: source=jurisprudence/philosophy-of-law.pdf page=1 expected=[{"id":"L18","text":"AN INTRODUCTION TO THE"},{"id":"L19","text":"PHILOSOPHY OF LAW"}] actual=[{"id":"L18","text":"AN INTRODUCTION TO THE"},{"id":"L19","text":"PHILOSOPHY OF LAW"}]
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 real PDF first pages > recognizes the manually labeled first-page title in modern-history/outline-notes.pdf
apps/api test: source=modern-history/outline-notes.pdf page=1 expected=[{"id":"L1","text":"中国近代史纲要知识点"}] actual=[{"id":"L1","text":"中国近代史纲要知识点"}]
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Linear Algebra
apps/api test: Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Linear Algebra
apps/api test: source=independent-generated-pdf/Linear Algebra page=1 expectedTitleBlockId=L1 actualTitleBlockIds=L1 expectedText="Linear Algebra"
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Data Structures
apps/api test: Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Data Structures
apps/api test: source=independent-generated-pdf/Data Structures page=1 expectedTitleBlockId=L1 actualTitleBlockIds=L1 expectedText="Data Structures"
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Modern History
apps/api test: Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Modern History
apps/api test: source=independent-generated-pdf/Modern History page=1 expectedTitleBlockId=L1 actualTitleBlockIds=L1 expectedText="Modern History"
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Philosophy of Law
apps/api test: Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Philosophy of Law
apps/api test: source=independent-generated-pdf/Philosophy of Law page=1 expectedTitleBlockId=L1 actualTitleBlockIds=L1 expectedText="Philosophy of Law"
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Microeconomics
apps/api test: Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Microeconomics
apps/api test: source=independent-generated-pdf/Microeconomics page=1 expectedTitleBlockId=L1 actualTitleBlockIds=L1 expectedText="Microeconomics"
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > retains a short native-text page without assigning it the title role
apps/api test: Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > retains a short native-text page without assigning it the title role
apps/api test: source=independent-generated-pdf/short-body page=1 expectedTitleBlockIds=none actualTitleBlockIds=none hasTextLayer=true OCRcalls=0
apps/api test:  ✓ src/adapters/pdf-title.test.ts (9 tests) 299ms
apps/api test:  Test Files  4 passed (4)
apps/api test:       Tests  15 passed (15)
apps/api test:    Start at  20:03:07
apps/api test:    Duration  666ms (import 58%, tests 35%, transform 5%, worker 2%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph

 ✓ scripts/track01-manifest.test.ts (27 tests) 9ms
 ✓ scripts/check-boundaries.test.ts (11 tests) 30ms
 ✓ scripts/export-json-schema.test.ts (10 tests) 2179ms
   ✓ AC3：JSON Schema 与 Zod 一致 (5)
     ✓ 已生成文件与 Zod 即时输出完全一致（diff 为空） 417ms
   ✓ AC3 反向：漂移必须被发现 (2)
     ✓ 改坏一份 JSON Schema 的约束，校验必须 FAIL 并点名 418ms
     ✓ 删除一份 JSON Schema，校验必须 FAIL 并报缺失 417ms
   ✓ 导出稳定性 (3)
     ✓ 重复导出得到相同字节（幂等） 464ms
     ✓ 临时目录不产生副作用（导出目标固定在 packages/schema/schemas） 450ms
stdout | scripts/parse03-metrics.test.ts > PARSE-03 AC1 —— 200 张真实可见幻灯片 > 逐份文本块计数偏差 < 10%，总精确率与召回率 ≥ 98%
[computer-networks] pages=144 truth=1141 actual=1141 TP=1141 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[probability] pages=39 truth=202 actual=202 TP=202 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[microeconomics] pages=12 truth=77 actual=77 TP=77 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[physiology] pages=13 truth=58 actual=58 TP=58 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[total] pages=208 truth=1478 TP=1478 FP=0 FN=0 P=1.0000 R=1.0000

 ✓ scripts/parse03-metrics.test.ts (1 test) 2701ms
   ✓ PARSE-03 AC1 —— 200 张真实可见幻灯片 (1)
     ✓ 逐份文本块计数偏差 < 10%，总精确率与召回率 ≥ 98% 2700ms
stdout | scripts/parse07-real-samples.test.ts > PARSE-07 AC1 —— 真实 PPTX 全样本 > 所有可绘块 bbox 均在 [0,1] 且 x0≤x1、y0≤y1
[PARSE-07] samples=4 pages=208 locatedBlocks=1709

 ✓ scripts/parse07-real-samples.test.ts (1 test) 2722ms
   ✓ PARSE-07 AC1 —— 真实 PPTX 全样本 (1)
     ✓ 所有可绘块 bbox 均在 [0,1] 且 x0≤x1、y0≤y1 2721ms

 Test Files  5 passed (5)
      Tests  50 passed (50)
   Start at  20:03:08
   Duration  3.00s (tests 97%, import 3%, transform 1%)

$ tsx scripts/check-boundaries.ts
== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==

[packages/schema] 扫描 13 个源文件，命中 0 处

[packages/engine] 扫描 14 个源文件，命中 0 处

[packages/docparse] 扫描 28 个源文件，命中 0 处

合计：55 个文件，0 处违规（允许范围：0）
$ tsx scripts/check-strict.ts
== 严格模式正向验证（真实代码零错误） ==
PASS  根 tsconfig 无错误
$ tsx scripts/check-strict.ts "--negative"
== 严格模式反例验证（探针必须被 tsc 抓到） ==
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
.tmp/strict-LS0pCm/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-LS0pCm/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-LS0pCm/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-LS0pCm/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
EXIT_CODE=0
```

**构建、Schema 一致性与无密钥入库检查输出**

```powershell
cd H:\ExamGraph
pnpm --filter @examgraph/engine build; Write-Output "BUILD_EXIT=$LASTEXITCODE"; pnpm schema:check; Write-Output "SCHEMA_EXIT=$LASTEXITCODE"
```

```text
$ tsup
CLI Building entry: src/index.ts
CLI Using tsconfig: tsconfig.json
CLI tsup v9.0.0
CLI Using tsup config: H:\ExamGraph\packages\engine\tsup.config.ts
CLI Target: node22
CLI Cleaning output folder
ESM Build start
ESM dist\index.js     25.90 KB
ESM dist\index.js.map 70.54 KB
ESM ⚡️ Build success in 97ms
DTS Build start
DTS ⚡️ Build success in 777ms
DTS dist\index.d.ts 11.66 KB
BUILD_EXIT=0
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
SCHEMA_EXIT=0
```

```powershell
cd H:\ExamGraph
$files = @('packages/engine/src/grade.ts','packages/engine/src/mastery.ts','packages/engine/src/closure.ts','packages/engine/src/greedy.ts','packages/engine/src/index.ts','packages/engine/src/raw-import.d.ts','packages/engine/src/__tests__/grade.test.ts','packages/engine/src/__tests__/mastery.test.ts','packages/engine/src/__tests__/greedy.test.ts','docs/handoff.md'); $hits = Select-String -Path $files -Pattern '(sk-[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|postgres://[^/\s]+:[^@\s]+@|Bearer\s+[A-Za-z0-9._-]{16,}|API_KEY\s*=\s*["''][^"'']+["'']|PRIVATE KEY)'; Write-Output "SCANNED_FILES=$($files.Count)"; Write-Output "SECRET_HITS=$(@($hits).Count)"; git diff HEAD -- packages/schema; Write-Output "SCHEMA_DIFF_EXIT=$LASTEXITCODE"
```

```text
SCANNED_FILES=10
SECRET_HITS=0
SCHEMA_DIFF_EXIT=0
```

## 八、规格疑问（可选）

无阻塞性规格冲突。附 1 条工程备忘：
- 本批新增辅助类型声明 `packages/engine/src/raw-import.d.ts`（仅用于 Vitest 测试中的 `?raw` 静态源码读取，不进入 `dist/` 产物，未列在 `feature_list.json` 的 `artifacts` 中），已通过 `lint`、`typecheck`、`build` 与 `check:boundaries`，无负面影响。

## 九、结论摘要（不超过 5 行）

`ENGINE-09`（round 1）总判定 **`PASS`**。AC1–AC4 经独立黑盒脚本（导入 `@examgraph/engine` dist 公开导出）全部通过：1000 次调用确定性唯一、48/48 正反变体规范化准确、等号边界与 `0`/`-200` 默认容差及显式容差优先全部符合 §5.11 与 D3 裁决、静态与动态核查均为纯计算零网络调用。共同基线 `pnpm verify`、`pnpm schema:check` 与包边界检查全绿，无阻塞，可按批次随同其余已通过项归档提交。
