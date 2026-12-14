import { describe, expect, it } from 'vitest';

import { cohenKappa } from './kappa.js';

describe('cohenKappa', () => {
  it('完全一致时 κ 为 1', () => {
    const result = cohenKappa([
      { a: 'hard', b: 'hard' },
      { a: 'soft', b: 'soft' },
      { a: 'hard', b: 'hard' },
    ]);
    expect(result.n).toBe(3);
    expect(result.observedAgreement).toBe(1);
    expect(result.kappa).toBe(1);
  });

  it('2x2 已知例：po=0.75、pe=0.5、κ=0.5', () => {
    const result = cohenKappa([
      { a: 'hard', b: 'hard' },
      { a: 'hard', b: 'soft' },
      { a: 'soft', b: 'soft' },
      { a: 'soft', b: 'soft' },
    ]);
    expect(result.observedAgreement).toBe(0.75);
    expect(result.expectedAgreement).toBe(0.5);
    expect(result.kappa).toBe(0.5);
    expect(result.matrix.hard?.hard).toBe(1);
    expect(result.matrix.hard?.soft).toBe(1);
    expect(result.matrix.soft?.soft).toBe(2);
  });

  it('支持 none/related 等扩展标签', () => {
    const result = cohenKappa([
      { a: 'hard', b: 'related' },
      { a: 'soft', b: 'none' },
      { a: 'none', b: 'none' },
    ]);
    expect(result.labels).toEqual(['hard', 'none', 'related', 'soft']);
    expect(result.observedAgreement).toBeCloseTo(1 / 3);
  });

  it('空输入返回零值', () => {
    const result = cohenKappa([]);
    expect(result.n).toBe(0);
    expect(result.kappa).toBe(0);
  });
});
