/**
 * Cohen's κ：用于 TRACK-02 双人依赖类型标注一致性。
 */
export interface KappaPair {
  a: string;
  b: string;
}

export interface KappaResult {
  n: number;
  observedAgreement: number;
  expectedAgreement: number;
  kappa: number;
  labels: string[];
  matrix: Record<string, Record<string, number>>;
}

export function cohenKappa(pairs: KappaPair[]): KappaResult {
  if (pairs.length === 0) {
    return {
      n: 0,
      observedAgreement: 0,
      expectedAgreement: 0,
      kappa: 0,
      labels: [],
      matrix: {},
    };
  }

  const labels = [...new Set(pairs.flatMap((pair) => [pair.a, pair.b]))].sort();
  const matrix: Record<string, Record<string, number>> = {};
  for (const a of labels) {
    matrix[a] = {};
    for (const b of labels) matrix[a]![b] = 0;
  }

  let agree = 0;
  for (const pair of pairs) {
    matrix[pair.a]![pair.b] = (matrix[pair.a]![pair.b] ?? 0) + 1;
    if (pair.a === pair.b) agree += 1;
  }

  const n = pairs.length;
  const observedAgreement = agree / n;
  let expectedAgreement = 0;
  for (const label of labels) {
    let aCount = 0;
    let bCount = 0;
    for (const other of labels) {
      aCount += matrix[label]![other] ?? 0;
      bCount += matrix[other]![label] ?? 0;
    }
    expectedAgreement += (aCount / n) * (bCount / n);
  }

  const denominator = 1 - expectedAgreement;
  const kappa = Math.abs(denominator) < 1e-12 ? 0 : (observedAgreement - expectedAgreement) / denominator;

  return { n, observedAgreement, expectedAgreement, kappa, labels, matrix };
}
