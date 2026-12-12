import type { ConfusionFactors } from '@examgraph/schema';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { confusionFactors, confusionScore, diagramNeed, recommendModes } from '../confusion.js';

const zero: ConfusionFactors = {
  difficulty: 0,
  chainDepth: 0,
  timeCost: 0,
  unmastered: 0,
  relationLoad: 0,
  penalty: 0,
};

const raw = {
  difficulty: 1,
  hardDepth: 0,
  minutes: 15,
  mastery: 1,
  degree: 0,
  averageDegree: 0,
};

describe('ENGINE-10 confusion', () => {
  it('AC2 maps all normalized factor boundaries and isolated courses', () => {
    expect(confusionFactors(raw)).toEqual(zero);
    expect(
      confusionFactors({
        difficulty: 5,
        hardDepth: 4,
        minutes: 90,
        mastery: 0,
        degree: 4,
        averageDegree: 2,
      }),
    ).toEqual({
      ...zero,
      difficulty: 1,
      chainDepth: 1,
      timeCost: 1,
      unmastered: 1,
      relationLoad: 1,
    });
    expect(confusionFactors({ ...raw, hardDepth: 8 }).chainDepth).toBe(1);
    expect(confusionFactors({ ...raw, minutes: 5 }).timeCost).toBe(0);
    expect(confusionFactors({ ...raw, minutes: 180 }).timeCost).toBe(1);
    expect(confusionFactors({ ...raw, difficulty: 3 }).difficulty).toBe(0.5);
    expect(confusionFactors({ ...raw, hardDepth: 2 }).chainDepth).toBe(0.5);
    expect(confusionFactors({ ...raw, minutes: 52.5 }).timeCost).toBe(0.5);
    expect(confusionFactors({ ...raw, mastery: 0.3 }).unmastered).toBe(0.7);
    expect(confusionFactors({ ...raw, degree: 1, averageDegree: 4 }).relationLoad).toBe(0.25);
  });

  it('uses the five specified weights', () => {
    expect(confusionScore({ ...zero, difficulty: 1 })).toBe(0.3);
    expect(confusionScore({ ...zero, chainDepth: 1 })).toBe(0.2);
    expect(confusionScore({ ...zero, timeCost: 1 })).toBe(0.15);
    expect(confusionScore({ ...zero, unmastered: 1 })).toBe(0.2);
    expect(confusionScore({ ...zero, relationLoad: 1 })).toBe(0.15);
  });

  it('AC3 applies the adjustable threshold first, including equality', () => {
    expect(diagramNeed(0.62, 0.62)).toBe('required');
    expect(diagramNeed(0.62 - 1e-9, 0.62)).toBe('optional');
    expect(diagramNeed(0.45, 0.62)).toBe('optional');
    expect(diagramNeed(0.45 - 1e-9, 0.62)).toBe('none');
    expect(diagramNeed(0.4, 0.4)).toBe('required');
    expect(diagramNeed(0.62, 0.7)).toBe('optional');
    expect(diagramNeed(0, 0)).toBe('required');
  });

  it('AC3 recommends practice for calculation and derivation, visual for comprehensive', () => {
    expect(recommendModes('calculation', 5, 'required')).toEqual(['practice', 'visual', 'read']);
    expect(recommendModes('derivation', 5, 'required')[0]).toBe('practice');
    expect(recommendModes('comprehensive', 1, 'none')).toEqual(['visual', 'practice', 'read']);
    expect(recommendModes('concept', 4, 'none')[0]).toBe('visual');
    expect(recommendModes('concept', 2, 'required')[0]).toBe('listen');
    expect(recommendModes('concept', 3, 'required')).toEqual(['visual', 'practice', 'read']);
    expect(recommendModes('concept', 3, 'optional')).toEqual(['listen', 'practice', 'read']);
    expect(recommendModes('calculation', 2, 'none')).toEqual(['practice', 'read']);
    expect(recommendModes('concept', 3, 'none')).toEqual(['listen', 'read']);
  });

  it('AC5 adds each feedback once and clamps the final score', () => {
    const penalties = [
      confusionFactors(raw).penalty,
      confusionFactors({ ...raw, selfcheckFailed: true }).penalty,
      confusionFactors({ ...raw, misunderstood: true }).penalty,
      confusionFactors({ ...raw, selfcheckFailed: true, misunderstood: true }).penalty,
    ];
    expect(penalties).toEqual([0, 0.25, 0.25, 0.5]);
    expect(confusionScore({ ...zero, penalty: 0.5 })).toBe(0.5);
    expect(
      confusionScore({
        difficulty: 1,
        chainDepth: 1,
        timeCost: 1,
        unmastered: 1,
        relationLoad: 1,
        penalty: 0.5,
      }),
    ).toBe(1);
  });

  it('AC6 is monotone and deterministic for 200 paired factor sets', () => {
    const unit = fc.integer({ min: 0, max: 1000 }).map((n) => n / 1000);
    const factors = fc.record({
      difficulty: unit,
      chainDepth: unit,
      timeCost: unit,
      unmastered: unit,
      relationLoad: unit,
      penalty: fc.constantFrom(0, 0.25, 0.5),
    });
    const rank = { none: 0, optional: 1, required: 2 };
    fc.assert(
      fc.property(factors, factors, unit, (a, b, threshold) => {
        const upper: ConfusionFactors = {
          difficulty: Math.max(a.difficulty, b.difficulty),
          chainDepth: Math.max(a.chainDepth, b.chainDepth),
          timeCost: Math.max(a.timeCost, b.timeCost),
          unmastered: Math.max(a.unmastered, b.unmastered),
          relationLoad: Math.max(a.relationLoad, b.relationLoad),
          penalty: Math.max(a.penalty, b.penalty),
        };
        const lo = confusionScore(a);
        const hi = confusionScore(upper);
        expect(hi).toBeGreaterThanOrEqual(lo);
        expect(rank[diagramNeed(hi, threshold)]).toBeGreaterThanOrEqual(
          rank[diagramNeed(lo, threshold)],
        );
        expect(confusionScore(a)).toBe(lo);
        expect(diagramNeed(lo, threshold)).toBe(diagramNeed(lo, threshold));
      }),
      { seed: 20261212, numRuns: 200 },
    );
  });
});
