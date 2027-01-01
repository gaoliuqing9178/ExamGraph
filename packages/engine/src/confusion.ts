/** ENGINE-10 — §4.11 normalized factors, raw routing, and node-type recommendations. */
import type { ConfusionFactors, DiagramNeed, LearnMode, NodeType } from '@examgraph/schema';

export interface ConfusionInput {
  difficulty: number;
  hardDepth: number;
  minutes: number;
  mastery: number;
  degree: number;
  averageDegree: number;
  selfcheckFailed?: boolean;
  misunderstood?: boolean;
}

function unit(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function confusionFactors(input: ConfusionInput): ConfusionFactors {
  return {
    difficulty: unit((input.difficulty - 1) / 4),
    chainDepth: unit(input.hardDepth / 4),
    timeCost: unit((input.minutes - 15) / 75),
    unmastered: unit(1 - input.mastery),
    relationLoad: input.averageDegree > 0 ? unit(input.degree / input.averageDegree) : 0,
    penalty: (input.selfcheckFailed ? 0.25 : 0) + (input.misunderstood ? 0.25 : 0),
  };
}

export function confusionScore(factors: ConfusionFactors): number {
  return unit(
    0.3 * factors.difficulty +
      0.2 * factors.chainDepth +
      0.15 * factors.timeCost +
      0.2 * factors.unmastered +
      0.15 * factors.relationLoad +
      factors.penalty,
  );
}

export function diagramNeed(confusion: number, threshold: number): DiagramNeed {
  if (confusion >= threshold) return 'required';
  return confusion >= 0.45 ? 'optional' : 'none';
}

export function recommendModes(
  nodeType: NodeType,
  difficulty: number,
  diagram: DiagramNeed,
): LearnMode[] {
  if (nodeType === 'calculation' || nodeType === 'derivation') {
    return diagram === 'required' ? ['practice', 'visual', 'read'] : ['practice', 'read'];
  }
  if (nodeType === 'comprehensive' || difficulty >= 4) return ['visual', 'practice', 'read'];
  if (difficulty <= 2) return ['listen', 'read'];
  if (diagram === 'required') return ['visual', 'practice', 'read'];
  return diagram === 'optional' ? ['listen', 'practice', 'read'] : ['listen', 'read'];
}
