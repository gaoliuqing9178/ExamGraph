/**
 * SCHEMA-01 AC1 —— 每个 schema 至少一条正向用例。
 *
 * 用「registry 全量遍历 + 具名断言」双轨：
 * - 遍历保证新增 schema 不会漏测；
 * - 具名断言保证关键 schema 的行为被明确固定。
 */
import { describe, expect, it } from 'vitest';

import * as S from '../index.js';
import { schemaRegistry } from '../registry.js';
import * as fx from '../__fixtures__/samples.js';

/** registry 里每个 schema 对应的合法样本 */
const SAMPLES: Record<string, unknown> = {
  BBox: fx.bbox,
  DocBlock: fx.docBlock,
  DocDiagnostic: { code: 'partial' },
  DocPage: fx.docPage,
  Evidence: fx.evidence,
  Chapter: fx.chapter,
  KnowledgeNode: fx.knowledgeNode,
  KnowledgeEdge: fx.knowledgeEdge,
  ExamQuestion: fx.examQuestion,
  ScopeSignal: fx.scopeSignal,
  HomeworkItem: fx.homeworkItem,
  CourseGraph: fx.courseGraph,
  LectureSection: fx.lectureSection,
  Lecture: fx.lecture,
  DiagramNode: fx.diagramNode,
  DiagramEdge: fx.diagramEdge,
  DiagramSpec: fx.diagramSpec,
  AudioSegment: fx.audioSegment,
  AudioAsset: fx.audioAsset,
  VoiceProfile: fx.voiceProfile,
  EdgeEdit: fx.edgeEdit,
  UserEdits: fx.userEdits,
  UserStudyState: fx.userStudyState,
  LearningEvent: fx.learningEvent,
  PlanParams: fx.planParams,
  ExplainCard: fx.explainCard,
  PlanTask: fx.planTask,
  ConfusionFactors: fx.confusionFactors,
  PlanDesign: fx.planDesign,
  Plan: fx.plan,
  QuizItem: fx.quizItem,
  QuizItemValidated: fx.quizItem,
};

describe('AC1 正向：每个 schema 可 parse 合法样本', () => {
  it.each(schemaRegistry.map((e) => e.name))('%s', (name) => {
    const entry = schemaRegistry.find((e) => e.name === name);
    const sample = SAMPLES[name];

    // 遍历保证覆盖：registry 里有的必须有样本，否则这条测试会失败并点名
    expect(sample, `schema ${name} 缺少正向样本`).toBeDefined();
    expect(() => entry?.schema.parse(sample)).not.toThrow();
  });

  it('registry 与样本表一一对应（无遗漏、无多余）', () => {
    const registered = schemaRegistry.map((e) => e.name).sort();
    const sampled = Object.keys(SAMPLES).sort();

    expect(sampled).toEqual(registered);
  });

  it('parse 后再 parse 得到相同结果（幂等）', () => {
    for (const entry of schemaRegistry) {
      const once = entry.schema.parse(SAMPLES[entry.name]);
      const twice = entry.schema.parse(once);
      expect(twice).toEqual(once);
    }
  });
});

describe('AC1 正向：关键契约字段', () => {
  it('CourseGraph.schemaVersion 必须是字面量 2', () => {
    expect(S.CourseGraphSchema.parse(fx.courseGraph).schemaVersion).toBe(2);
    expect(S.CourseGraphSchema.safeParse({ ...fx.courseGraph, schemaVersion: 1 }).success).toBe(
      false,
    );
  });

  it('UserStudyState.schemaVersion 必须是字面量 2', () => {
    expect(S.UserStudyStateSchema.parse(fx.userStudyState).schemaVersion).toBe(2);
    expect(
      S.UserStudyStateSchema.safeParse({ ...fx.userStudyState, schemaVersion: 3 }).success,
    ).toBe(false);
  });

  it('UserStudyState 可选携带考试日期与范围原文，省略时保持向后兼容（D4 裁决）', () => {
    const legacy = S.UserStudyStateSchema.parse(fx.userStudyState);
    expect(legacy).not.toHaveProperty('examDate');
    expect(legacy).not.toHaveProperty('scopeText');

    const extended = S.UserStudyStateSchema.parse({
      ...fx.userStudyState,
      examDate: '2026-12-20',
      scopeText: '第 1–4 章全部；重点：CIDR 子网划分',
    });
    expect(extended.examDate).toBe('2026-12-20');
    expect(extended.scopeText).toBe('第 1–4 章全部；重点：CIDR 子网划分');
  });

  it('PlanParams 13 个参数齐全且全部必填', () => {
    const parsed = S.PlanParamsSchema.parse(fx.planParams);
    expect(Object.keys(parsed)).toHaveLength(13);
    expect(parsed.confusionThreshold).toBe(0.62);
    expect(parsed.diagramBudget).toBe(24);

    // 缺任何一个都应被拒
    for (const key of Object.keys(parsed)) {
      const rest: Record<string, unknown> = { ...parsed };
      delete rest[key];
      expect(S.PlanParamsSchema.safeParse(rest).success, `缺少 ${key} 应被拒绝`).toBe(false);
    }
  });

  it('WeightShares 不强制归一化（已裁决），只限制范围', () => {
    // 和为 1：合法
    expect(
      S.WeightSharesSchema.safeParse({ scope: 0.4, exam: 0.3, homework: 0.2, outline: 0.1 })
        .success,
    ).toBe(true);
    // 和不为 1：仍合法（归一化由引擎层做）
    expect(
      S.WeightSharesSchema.safeParse({ scope: 1, exam: 1, homework: 1, outline: 1 }).success,
    ).toBe(true);
    // 越界：拒绝
    expect(
      S.WeightSharesSchema.safeParse({ scope: 1.2, exam: 0, homework: 0, outline: 0 }).success,
    ).toBe(false);
  });

  it('DiagramNode.label 长度不在 schema 层限制（已裁决，交给 §5.10 校验器）', () => {
    const long = 'x'.repeat(40);
    expect(S.DiagramNodeSchema.safeParse({ ...fx.diagramNode, label: long }).success).toBe(true);
  });

  it('D2 DocKind 支持独立图片，DocPage 诊断与 bbox 缺失向后兼容', () => {
    expect(S.DocKindSchema.parse('image')).toBe('image');
    expect(S.CourseGraphSchema.parse({
      ...fx.courseGraph,
      docs: fx.courseGraph.docs.map((doc) => ({ ...doc, kind: 'image' })),
    }).docs[0]?.kind).toBe('image');
    expect(S.DocPageSchema.safeParse({ ...fx.docPage, kind: 'image' }).success).toBe(true);
    expect(
      S.DocPageSchema.safeParse({
        ...fx.docPage,
        diagnostics: [
          { code: 'partial' },
          { code: 'ocr_degraded', message: 'OCR fallback used' },
          { code: 'render_failed' },
          { code: 'ratio_mismatch' },
        ],
      }).success,
    ).toBe(true);
    expect(S.DocPageSchema.parse(fx.docPage)).not.toHaveProperty('diagnostics');
    expect(S.DocBlockSchema.safeParse({ ...fx.docBlock, bbox: undefined }).success).toBe(true);
  });

  it('LearnMode 覆盖 §3.3 的 5 种学习方式', () => {
    expect(S.LearnModeSchema.options).toEqual(['read', 'listen', 'visual', 'practice', 'recall']);
  });

  it('DependencyType 含 related（仅展示，永不参与约束）', () => {
    expect(S.DependencyTypeSchema.options).toContain('related');
  });
});
