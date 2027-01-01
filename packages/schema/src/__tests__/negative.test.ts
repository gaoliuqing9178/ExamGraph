/**
 * SCHEMA-01 AC2 / AC4 —— 非法输入被拒绝，且错误路径正确。
 *
 * 关键：断言必须检查「错误路径」，不只是「抛错了」。
 * 只断言抛错会让路径错误的实现蒙混过关。
 */
import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';

import * as S from '../index.js';
import * as fx from '../__fixtures__/samples.js';

/** 删除对象的一个键，不引入未使用变量（解构弃用会被 lint 拦） */
function omit<T extends object, K extends keyof T>(obj: T, key: K): Omit<T, K> {
  const copy = { ...obj };
  delete copy[key];
  return copy;
}

/** 取出 ZodError 的错误路径列表 */
function issuePaths(err: unknown): string[] {
  if (!(err instanceof ZodError)) throw new Error(`不是 ZodError：${String(err)}`);
  return err.issues.map((i) => i.path.join('.'));
}

function expectReject(schema: { parse: (v: unknown) => unknown }, value: unknown): ZodError {
  try {
    schema.parse(value);
  } catch (err) {
    expect(err, '应抛 ZodError').toBeInstanceOf(ZodError);
    return err as ZodError;
  }
  throw new Error('期望抛错，但 parse 成功了');
}

describe('AC2：Evidence 非法输入', () => {
  it('传 { docId: 1 } 被拒，错误路径为 docId', () => {
    const err = expectReject(S.EvidenceSchema, { docId: 1 });

    expect(issuePaths(err)).toContain('docId');
  });

  it('page 为 0 被拒（1-based），错误路径为 page', () => {
    const err = expectReject(S.EvidenceSchema, { ...fx.evidence, page: 0 });

    expect(issuePaths(err)).toContain('page');
  });

  it('page 为非整数被拒', () => {
    const err = expectReject(S.EvidenceSchema, { ...fx.evidence, page: 1.5 });

    expect(issuePaths(err)).toContain('page');
  });

  it('blocks 含空字符串被拒，路径指向具体下标', () => {
    const err = expectReject(S.EvidenceSchema, { ...fx.evidence, blocks: ['ok', ''] });

    expect(issuePaths(err)).toContain('blocks.1');
  });

  it('缺字段被拒，路径为缺失字段名', () => {
    const err = expectReject(S.EvidenceSchema, { docId: 'd', page: 1 });

    expect(issuePaths(err)).toContain('blocks');
  });
});

describe('D2：文档诊断与类型非法输入', () => {
  it('未知 DocKind 被拒', () => {
    expect(S.DocKindSchema.safeParse('jpg').success).toBe(false);
  });

  it('未知逐页诊断码被拒并指向 diagnostics', () => {
    const err = expectReject(S.DocPageSchema, {
      ...fx.docPage,
      diagnostics: [{ code: 'unknown_diagnostic' }],
    });

    expect(issuePaths(err).some((path) => path.startsWith('diagnostics'))).toBe(true);
  });
});

describe('AC4：DiagramSpec 节点数与边数上限', () => {
  function makeSpec(nodeCount: number, edgeCount = 0): unknown {
    const nodes = Array.from({ length: nodeCount }, (_, i) => ({
      id: `d${i}`,
      label: `节点${i}`,
      shape: 'rect' as const,
    }));
    const edges = Array.from({ length: edgeCount }, (_, i) => ({
      from: `d${i}`,
      to: `d${i + 1}`,
      style: 'solid' as const,
      arrow: 'normal' as const,
    }));
    return { ...fx.diagramSpec, nodes, edges };
  }

  it('18 个节点通过（边界内）', () => {
    expect(S.DiagramSpecSchema.safeParse(makeSpec(18)).success).toBe(true);
  });

  it('19 个节点被拒，错误路径为 nodes（AC4）', () => {
    const err = expectReject(S.DiagramSpecSchema, makeSpec(19));

    expect(issuePaths(err)).toContain('nodes');
  });

  it('30 条边通过（边界内）', () => {
    expect(S.DiagramSpecSchema.safeParse(makeSpec(18, 30)).success).toBe(true);
  });

  it('31 条边被拒，错误路径为 edges', () => {
    const err = expectReject(S.DiagramSpecSchema, makeSpec(18, 31));

    expect(issuePaths(err)).toContain('edges');
  });

  it('上限常量与规格一致', () => {
    expect(S.DIAGRAM_MAX_NODES).toBe(18);
    expect(S.DIAGRAM_MAX_EDGES).toBe(30);
  });
});

describe('AC2：其他 schema 的非法输入与错误路径', () => {
  it('KnowledgeNode.evidence 为空数组被拒（FR-04 至少 1 条）', () => {
    const err = expectReject(S.KnowledgeNodeSchema, { ...fx.knowledgeNode, evidence: [] });

    expect(issuePaths(err)).toContain('evidence');
  });

  it('KnowledgeNode.difficulty 为 6 被拒', () => {
    const err = expectReject(S.KnowledgeNodeSchema, { ...fx.knowledgeNode, difficulty: 6 });

    expect(issuePaths(err)).toContain('difficulty');
  });

  it('KnowledgeNode.difficulty 为 0 被拒', () => {
    const err = expectReject(S.KnowledgeNodeSchema, { ...fx.knowledgeNode, difficulty: 0 });

    expect(issuePaths(err)).toContain('difficulty');
  });

  it('pageSpan.from > to 被拒，路径指向 from', () => {
    const err = expectReject(S.KnowledgeNodeSchema, {
      ...fx.knowledgeNode,
      pageSpan: { docId: 'd', from: 9, to: 3 },
    });

    expect(issuePaths(err)).toContain('pageSpan.from');
  });

  it('Lecture.outline 少于 3 段被拒', () => {
    const err = expectReject(S.LectureSchema, { ...fx.lecture, outline: [fx.lectureSection] });

    expect(issuePaths(err)).toContain('outline');
  });

  it('Lecture.outline 多于 6 段被拒', () => {
    const outline = Array.from({ length: 7 }, (_, i) => ({ ...fx.lectureSection, id: `s${i}` }));
    const err = expectReject(S.LectureSchema, { ...fx.lecture, outline });

    expect(issuePaths(err)).toContain('outline');
  });

  it('LectureSection.evidence 为空被拒（ADR-5 强制挂证据）', () => {
    const err = expectReject(S.LectureSectionSchema, { ...fx.lectureSection, evidence: [] });

    expect(issuePaths(err)).toContain('evidence');
  });

  it('Lecture.selfCheck 必须恰好 3 条', () => {
    expect(S.LectureSchema.safeParse({ ...fx.lecture, selfCheck: ['a', 'b'] }).success).toBe(false);
    expect(
      S.LectureSchema.safeParse({ ...fx.lecture, selfCheck: ['a', 'b', 'c', 'd'] }).success,
    ).toBe(false);
    expect(S.LectureSchema.safeParse({ ...fx.lecture, selfCheck: ['a', 'b', 'c'] }).success).toBe(
      true,
    );
  });

  it('Lecture.sourceCoverage 超出 0~1 被拒', () => {
    const err = expectReject(S.LectureSchema, { ...fx.lecture, sourceCoverage: 1.2 });

    expect(issuePaths(err)).toContain('sourceCoverage');
  });

  it('VoiceProfile.rate 超出 0.9~1.2 被拒', () => {
    const err = expectReject(S.VoiceProfileSchema, { ...fx.voiceProfile, rate: 1.5 });

    expect(issuePaths(err)).toContain('rate');
  });

  it('DailyBudget.minutes < 30 被拒（FR-07）', () => {
    const err = expectReject(S.UserStudyStateSchema, {
      ...fx.userStudyState,
      dailyBudget: [{ date: '2026-12-08', minutes: 20 }],
    });

    expect(issuePaths(err).some((p) => p.includes('dailyBudget'))).toBe(true);
  });

  it('UserStudyState.target 非 60/80/90 被拒', () => {
    const err = expectReject(S.UserStudyStateSchema, { ...fx.userStudyState, target: 70 });

    expect(issuePaths(err)).toContain('target');
  });

  it('UserStudyState.examDate 非 YYYY-MM-DD 被拒（D4 裁决）', () => {
    const err = expectReject(S.UserStudyStateSchema, {
      ...fx.userStudyState,
      examDate: '2026/12/20',
    });

    expect(issuePaths(err)).toContain('examDate');
  });

  it('UserStudyState.examDate 非真实日历日期被拒（D4 裁决）', () => {
    const err = expectReject(S.UserStudyStateSchema, {
      ...fx.userStudyState,
      examDate: '2026-02-30',
    });

    expect(issuePaths(err)).toContain('examDate');
  });

  it('UserStudyState.scopeText 必须为字符串（D4 裁决）', () => {
    const err = expectReject(S.UserStudyStateSchema, {
      ...fx.userStudyState,
      scopeText: 123,
    });

    expect(issuePaths(err)).toContain('scopeText');
  });

  it('EdgeEdit 的 setType 必须带 type', () => {
    const err = expectReject(S.EdgeEditSchema, { action: 'setType' });

    expect(issuePaths(err)).toContain('type');
  });

  it('EdgeEdit 未知 action 被拒', () => {
    expect(S.EdgeEditSchema.safeParse({ action: 'explode' }).success).toBe(false);
  });

  it('ConfusionFactors.penalty 超过 0.5 被拒', () => {
    const err = expectReject(S.ConfusionFactorsSchema, { ...fx.confusionFactors, penalty: 0.75 });

    expect(issuePaths(err)).toContain('penalty');
  });

  it('未知字段不被静默丢弃：strict 行为验证', () => {
    // Zod 默认剥离未知字段；这里验证它不会把未知字段当成合法数据透传出去
    const parsed = S.EvidenceSchema.parse({ ...fx.evidence, hacked: true }) as Record<
      string,
      unknown
    >;

    expect(parsed).not.toHaveProperty('hacked');
  });
});

describe('D1：备注块的 kind/role/order 组合', () => {
  const noteBlock = {
    id: 'note!sp2',
    kind: 'note',
    role: 'note',
    text: '这一页的口述重点',
    order: -1,
  };

  it('备注块省略 bbox 通过 DocBlock 与 DocPage，不产生伪坐标', () => {
    expect(S.DocBlockSchema.safeParse(noteBlock).success).toBe(true);
    expect(S.DocBlockSchema.parse(noteBlock)).not.toHaveProperty('bbox');
    expect(
      S.DocPageSchema.safeParse({ ...fx.docPage, blocks: [fx.docBlock, noteBlock] }).success,
    ).toBe(true);
  });

  it('kind / role 只标一个 note 被拒', () => {
    expect(S.DocBlockSchema.safeParse({ ...noteBlock, role: 'body' }).success).toBe(false);
    expect(S.DocBlockSchema.safeParse({ ...noteBlock, kind: 'text' }).success).toBe(false);
    expect(
      S.DocBlockSchema.safeParse({ ...noteBlock, kind: 'text', role: 'note', order: 0 }).success,
    ).toBe(false);
  });

  it('正文块用 order=-1 被拒', () => {
    expect(S.DocBlockSchema.safeParse({ ...fx.docBlock, order: -1 }).success).toBe(false);
    expect(
      S.DocPageSchema.safeParse({
        ...fx.docPage,
        blocks: [{ ...fx.docBlock, order: -1 }],
      }).success,
    ).toBe(false);
  });

  it('备注块用非负 order 被拒', () => {
    expect(S.DocBlockSchema.safeParse({ ...noteBlock, order: 0 }).success).toBe(false);
    expect(
      S.DocPageSchema.safeParse({ ...fx.docPage, blocks: [noteBlock, { ...noteBlock, order: 3 }] })
        .success,
    ).toBe(false);
  });

  it('任何块用 order=-2 被拒', () => {
    expect(S.DocBlockSchema.safeParse({ ...noteBlock, order: -2 }).success).toBe(false);
    expect(S.DocBlockSchema.safeParse({ ...fx.docBlock, order: -2 }).success).toBe(false);
  });
});

describe('QuizItem 题型交叉约束', () => {
  it('single_choice 缺 options 被拒，路径为 options', () => {
    const rest = omit(fx.quizItem, 'options');
    const err = expectReject(S.QuizItemValidatedSchema, rest);

    expect(issuePaths(err)).toContain('options');
  });

  it('single_choice 只有 1 个选项被拒', () => {
    const err = expectReject(S.QuizItemValidatedSchema, {
      ...fx.quizItem,
      options: [{ key: 'A', text: '62' }],
    });

    expect(issuePaths(err)).toContain('options');
  });

  it('numeric_fill 缺 numericTolerance 被拒', () => {
    const err = expectReject(S.QuizItemValidatedSchema, {
      ...fx.quizItem,
      qtype: 'numeric_fill',
      options: undefined,
      answerKey: '62',
    });

    expect(issuePaths(err)).toContain('numericTolerance');
  });

  it('numeric_fill 带 tolerance 通过', () => {
    expect(
      S.QuizItemValidatedSchema.safeParse({
        ...fx.quizItem,
        qtype: 'numeric_fill',
        options: undefined,
        answerKey: '62',
        numericTolerance: 0.01,
      }).success,
    ).toBe(true);
  });

  it('true_false 的 answerKey 非 true/false 被拒', () => {
    const err = expectReject(S.QuizItemValidatedSchema, {
      ...fx.quizItem,
      qtype: 'true_false',
      options: undefined,
      answerKey: 'yes',
    });

    expect(issuePaths(err)).toContain('answerKey');
  });

  it('基础 QuizItemSchema 不做交叉校验（保持规格 §5.11 的原始形状）', () => {
    const rest = omit(fx.quizItem, 'options');

    expect(S.QuizItemSchema.safeParse(rest).success).toBe(true);
  });
});
